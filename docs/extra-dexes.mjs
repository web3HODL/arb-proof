// Base deployments and read-only ABI adapters. Source provenance: README.
const Z='0x'+'0'.repeat(40), WETH='0x4200000000000000000000000000000000000006';
const USDC='0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const U128=(1n<<128n)-1n, LOW=4295128740n, HIGH=1461446703485210103287273052203988822378723970341n;
const SAMPLE='0x000000000000000000000000000000000000dead';
const METRIC_POOL='0xcade13c7a8b6bd3d4d60b5cc84d78897831db655';
const w=n=>BigInt(n).toString(16).padStart(64,'0');
const a=x=>x.slice(2).padStart(64,'0');
export const SPECIAL=Object.freeze([
  {id:'metric',name:'Metric v1',kind:'metric',target:'0x3b9ea79f482094323d06064e637a7f4528560fcb',note:'One validated WETH/USDC pool; sample caller',factory:'0x2a53833cc95548cf52c7b159110e22d3a9018f32'},
  {id:'hanji',name:'Hanji Protocol',kind:'hanji',target:'0xc032b6dfec3511a00cde9ea341d140f4733609de',evidenceOnly:true,note:'WETH/USDC book depth only; not ranked'},
  {id:'kipseli',name:'Kipseli',kind:'kipseli',target:'0x62aff80b3d2afe0e497f1ef735a6fdc9c3ef1acf',evidenceOnly:true,note:'Unsigned indicative quotes; not ranked'},
  {id:'elfomo',name:'ElfomoFi',kind:'elfomo',target:'0xf0f0f0f0fb0d738452efd03a28e8be14c76d5f73'},
  {id:'solid',name:'Solidly V3',kind:'solid',factory:'0x70fe4a44ea505cfa3a57b95cf2862d4fd5f0f687',routes:[1,10,50]},
  {id:'quick',name:'QuickSwap V4',kind:'quick',factory:'0xc5396866754799b9720125b104ae01d935ab9c7b',target:'0x23e0583a3a000d567bb3848115065c1890d87fb5'},
].map(Object.freeze));
function decode(hex,n=null) {
  if(typeof hex!=='string'||!/^0x[0-9a-f]+$/i.test(hex)||hex.length>65538||(hex.length-2)%64!==0) throw Error('Invalid ABI words.');
  const out=hex.slice(2).match(/.{64}/g).map(x=>BigInt('0x'+x));
  if(n!==null&&out.length!==n) throw Error('Unexpected ABI width.');
  return out;
}
function address(x) {
  if(x===undefined||x>=1n<<160n) throw Error('Invalid address word.');
  return '0x'+x.toString(16).padStart(40,'0');
}
function bookLevels(hex) {
  const v=decode(hex);
  if(v.length<4||v[0]!==64n||v[2]>8n||v[1]!==96n+32n*v[2]) throw Error('Invalid depth ABI.');
  const n=Number(v[2]);
  if(v.length!==4+2*n||v[3+n]!==BigInt(n)) throw Error('Depth size mismatch.');
  return n;
}
export async function fetchSpecial(venue,from,to,amount,call) {
  const route=async (label,fn)=>{
    const base={venue:venue.name,route:label};
    const state=(status,extra={})=>({...base,...extra,state:status});
    const quote=(out,extra={})=>out>0n?state('quoted',{...extra,from,to,amountIn:amount.toString(),amountOut:out.toString()}):state('zero_output',extra);
    try {return await fn(state,quote);} catch {return state('unknown',{reason:'Read failed or returned invalid data.'});}
  };
  if(venue.kind==='elfomo') return [await route('direct USDC pair',async(_,q)=>{
    const [out]=decode(await call(venue.target,'0x4aa06652'+a(from)+a(to)+w(amount)),1);
    return q(out,{quoteContract:venue.target,assumption:'Default caller / partner 0; fees can differ by caller.'});
  })];
  if(venue.kind==='quick') return [await route('standard Algebra pool',async(s,q)=>{
    const pool=address(decode(await call(venue.factory,'0xd9a641e1'+a(from)+a(to)),1)[0]);
    if(pool===Z) return s('no_pool');
    const [out,spent,sqrt,ticks,,fee]=decode(await call(venue.target,'0xe94764c4'+a(from)+a(to)+a(Z)+w(amount)+w(0)),6);
    if(sqrt<LOW || sqrt>HIGH || ticks>=1n<<32n) throw Error('Invalid post-swap price or tick count.');
    if(spent!==amount) return s('unknown',{pool,reason:'Quoter did not consume full input.'});
    if(fee>=65536n) throw Error('Invalid fee.');
    return q(out,{pool,feePpm:fee.toString()});
  })];
  if(venue.kind==='solid') return Promise.all(venue.routes.map(spacing=>route(`tick spacing ${spacing}`,async(s,q)=>{
    if(amount>=1n<<255n) return s('unknown',{reason:'Input exceeds signed swap limit.'});
    const pool=address(decode(await call(venue.factory,'0x28af8d0b'+a(from)+a(to)+w(spacing)),1)[0]);
    if(pool===Z) return s('no_pool');
    const [t0,t1]=(await Promise.all(['0x0dfe1681','0xd21220a7'].map(data=>call(pool,data)))).map(result=>address(decode(result,1)[0]));
    const forward=t0===from&&t1===to;
    if(!forward&&!(t1===from&&t0===to)) throw Error('Pool identity mismatch.');
    const [raw0,raw1,sqrt,rawTick,liquidity]=decode(await call(pool,'0x5d41514b'+w(forward?1:0)+w(amount)+w(forward?LOW:HIGH)),5);
    const tick=BigInt.asIntN(24,rawTick);
    if(sqrt<LOW||sqrt>HIGH||sqrt>=1n<<160n||BigInt.asUintN(256,tick)!==rawTick||liquidity>U128) throw Error('Invalid post-swap state.');
    const deltas=[raw0,raw1].map(x=>BigInt.asIntN(256,x));
    const [spent,out]=forward?deltas:[deltas[1],deltas[0]];
    if(spent===0n&&out===0n) return s('zero_output',{pool});
    if(spent!==amount||out>=0n) return s('unknown',{pool,reason:'Swap did not consume full input.'});
    return q(-out,{pool});
  })));
  if(venue.kind==='metric') return [await route('curated WETH/USDC pool',async(s,q)=>{
    if(![from,to].includes(WETH)) return s('unsupported_pair',{reason:'Only the validated WETH/USDC pool is indexed.'});
    if(amount>U128) return s('unknown',{reason:'Input exceeds uint128.'});
    const [factory,t0,t1]=decode(await call(METRIC_POOL,'0xbcdb4dad')).slice(0,3).map(address);
    const forward=t0===from&&t1===to;
    if(factory!==venue.factory||(!forward&&!(t1===from&&t0===to))) throw Error('Pool identity mismatch.');
    const payload=a(METRIC_POOL)+a(SAMPLE)+a(SAMPLE)+w(forward?1:0)+w(amount)+w(forward?0n:U128)+w(224)+w(0);
    const [spent,out]=decode(await call(venue.target,'0x67a00105'+payload,Z),2);
    if(spent!==amount) return s('unknown',{pool:METRIC_POOL,reason:'Quoter did not consume full input.'});
    return q(out,{pool:METRIC_POOL,assumption:'Only the curated pool, with a public sample sender and recipient.'});
  })];
  if(venue.kind==='kipseli') return [await route('unsigned indicative quote',async(s)=>{
    const [quoteAsset,quoter]=(await Promise.all(['0x4a64d67d','0x7133a38e'].map(data=>call(venue.target,data)))).map(result=>address(decode(result,1)[0]));
    if(quoteAsset!==USDC||quoter===Z) throw Error('Invalid lens.');
    const [value]=decode(await call(quoter,'0xad18ad0c'+a(from)+w(amount)+a(to)),1);
    return s(value>0n?'indicative':'zero_output',{quoteContract:quoter,amountIn:amount.toString(),amountOut:value.toString(),reason:'Unsigned reference only. Signed executable pricing is not verified.'});
  })];
  if(venue.kind==='hanji') return [await route('ETH/USDC order-book depth',async(s)=>{
    if(![from,to].includes(WETH)) return s('unsupported_pair',{reason:'Only the validated ETH/USDC book is monitored.'});
    const pool='0x6a6951db3bb99f76a8ccb9f8a8399b613666298b';
    const buy=from===USDC;
    const levels=bookLevels(await call(venue.target,'0x1c5f5589'+a(pool)+w(buy?1:0)+w(8)));
    return s(levels?'depth_only':'no_depth',{pool,levels,reason:levels?'Visible book only; usable execution depth and fees not verified.':'No visible orders in the sampled book.'});
  })];
  throw Error('Unknown adapter.');
}
