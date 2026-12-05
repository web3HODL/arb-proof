// ABI-only, read-only Base round-trip estimator. No wallet or third-party JS.
import { SPECIAL, fetchSpecial } from './extra-dexes.mjs';
export const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
export const WETH = '0x4200000000000000000000000000000000000006';
export const UNI = '0x3d4e44eb1374240ce5f1b871ab261cd16335b76a';
export const UNI_FACTORY = '0x33128a8fc17869897dce68ed026d694621f6fdfd';
export const AERO = '0xcf77a3ba9a5ca399b7c97c74d54e5b1beb874e43';
export const AERO_FACTORY = '0x420dd381b31aef6683db6b902084cb0ffece40da';
export const ENDPOINTS = ['https://base-rpc.publicnode.com','https://mainnet.base.org'];
const ZERO = '0x' + '0'.repeat(40);
const LIMIT = 2n ** 256n;
const MIN_SQRT = 4295128739n;
const MAX_SQRT = 1461446703485210103287273052203988822378723970342n;
const uni = { id:'uniswap', name:'Uniswap V3', kind:'v3', routes:[100,500,3000,10000], factory:UNI_FACTORY, target:UNI };
const aero = { id:'aerodrome', name:'Aerodrome Classic', kind:'aero', routes:[false,true], factory:AERO_FACTORY, target:AERO };
const pancake = { id:'pancake', name:'PancakeSwap V3', kind:'v3', routes:[100,500,2500,10000], factory:'0x0bfbcf9fa4f9c56b0f40a671ad40e0805a091865', target:'0xb048bbc1ee6b733fffcfb9e9cef7375518e25997' };
const lunar = { id:'lunar', name:'LunarBase', kind:'lunar', target:'0x0000efc4ec03a7c47d3a38a9be7ff1d52dd01b99', note:'WETH/USDC only; requires ETH wrapping or unwrapping' };
const venues=[uni,aero,pancake,...SPECIAL.slice(0,5),lunar,SPECIAL[5]];
export const DEXES=Object.freeze(venues.map(({id,name,note,evidenceOnly})=>Object.freeze({id,name,note,evidenceOnly:!!evidenceOnly})));
const uint = n => BigInt(n).toString(16).padStart(64,'0');
const enc = a => a.slice(2).padStart(64,'0');
const isAddress = a => typeof a==='string' && /^0x[0-9a-f]{40}$/i.test(a);

export function units(value, decimals) {
  const s = String(value).trim();
  if (!Number.isInteger(decimals) || decimals<0 || decimals>36 || !/^\d{1,48}(?:\.\d{1,36})?$/.test(s)) throw Error('Enter a plain non-negative decimal number.');
  const [whole,fraction=''] = s.split('.');
  if (fraction.length>decimals) throw Error(`Maximum ${decimals} decimal places.`);
  const n = BigInt(whole+fraction.padEnd(decimals,'0'));
  if (n>=LIMIT) throw Error('Number too large.');
  return n;
}

export function format(n, decimals) {
  const v=BigInt(n), s=(v<0n?-v:v).toString().padStart(decimals+1,'0');
  const dot=decimals ? s.slice(-decimals).replace(/0+$/,'') : '';
  return (v<0n?'-':'')+(decimals?s.slice(0,-decimals):s)+(dot?'.'+dot:'');
}

export function calculate(input, output, gas, other, bps) {
  const haircut=(output*bps+9999n)/10000n;
  const gross=output-input;
  return {gross,haircut,net:gas===null?null:gross-gas-other-haircut};
}

export function rpc(url, fetcher=fetch) {
  if (!ENDPOINTS.includes(url)) throw Error('Unsupported RPC.');
  let id=0;
  return async (method,params) => {
    if (!['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call'].includes(method)) throw Error('Read-only RPC method required.');
    const requestId=++id;
    const res=await fetcher(url,{method:'POST',headers:{'Content-Type':'application/json'},
      credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(7000),
      body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params})});
    if(!res.ok) throw Error('RPC HTTP request failed.');
    const out=await res.json();
    if(out?.jsonrpc!=='2.0'||out.id!==requestId||out.error||!Object.hasOwn(out,'result')) throw Error('RPC response unavailable or invalid.');
    return out.result;
  };
}

function words(hex,count) {
  if (typeof hex!=='string'||!/^0x[0-9a-f]+$/i.test(hex)||hex.length!==2+64*count) throw Error('Unexpected quote ABI response.');
  return Array.from({length:count},(_,i)=>BigInt('0x'+hex.slice(2+i*64,66+i*64)));
}
function blockInfo(b,now) {
  if (!b || !/^0x[0-9a-f]{64}$/i.test(b.hash) || !/^0x[0-9a-f]{1,14}$/i.test(b.number) || !/^0x[0-9a-f]{1,12}$/i.test(b.timestamp)) throw Error('RPC returned an invalid Base block.');
  const timestamp=Number(BigInt(b.timestamp))*1000;
  if (now()-timestamp>60000 || timestamp-now()>15000) throw Error('Quote snapshot is stale or local clock is incorrect. Retry.');
  return {number:b.number,hash:b.hash.toLowerCase(),timestamp};
}
function routeId(venue, route) {
  return venue.kind==='v3' ? `${route} ppm` : route ? 'stable' : 'volatile';
}
async function lunarQuote(venue, from, to, amount, call) {
  const base={venue:venue.name,route:'native ETH / USDC',pool:venue.target};
  let row;
  if (![from,to].includes(WETH)) row={...base,state:'unsupported_pair'};
  else {
    try {
      const [x,y,paused]=await Promise.all([
        call(venue.target,'0xc1599bd9'),call(venue.target,'0x45b3fe42'),call(venue.target,'0x5c975abb'),
      ]);
      if(words(x,1)[0]!==0n || words(y,1)[0]!==BigInt(USDC) || words(paused,1)[0]>1n) throw Error('Pool identity mismatch.');
      if(words(paused,1)[0]===1n) row={...base,state:'unavailable',reason:'Pool is paused.'};
      else {
        const [out]=words(await call(venue.target,'0x12be4fe0'+enc(from===WETH?ZERO:from)+enc(to===WETH?ZERO:to)+uint(amount)),1);
        row=out ? {...base,state:'quoted',from,to,amountIn:amount.toString(),amountOut:out.toString(),
          conversion:from===WETH?'unwrap WETH → native ETH':'wrap native ETH → WETH'} : {...base,state:'zero_output'};
      }
    } catch { row={...base,state:'unknown',reason:'Native pool or quote read failed.'}; }
  }
  return {quote:row.state==='quoted'?row:null,rows:[row]};
}
async function best(venue, from, to, amount, call) {
  if(venue.kind==='lunar') return lunarQuote(venue,from,to,amount,call);
  const rows=venue.kind!=='v3'&&venue.kind!=='aero' ? await fetchSpecial(venue,from,to,amount,call) : await Promise.all(venue.routes.map(async route=>{
    const label=routeId(venue,route);
    try {
      const p=words(await call(venue.factory,(venue.kind==='v3'?'0x1698ee82':'0x79bc57d5')+enc(from)+enc(to)+uint(route)),1)[0];
      if (p>=2n**160n) throw Error('Invalid pool address.');
      if (!p) return {venue:venue.name,route:label,state:'no_pool'};
      const pool='0x'+p.toString(16).padStart(40,'0');
      let out, gasEstimate;
      if (venue.kind==='v3') {
        const [received,sqrt,ticks,estimate]=words(await call(venue.target,'0xc6a5026a'+enc(from)+enc(to)+uint(amount)+uint(route)+uint(0)),4);
        if(ticks>=1n<<32n) throw Error('Invalid tick count.');
        if (sqrt<=MIN_SQRT+1n || sqrt>=MAX_SQRT-1n) return {venue:venue.name,route:label,pool,state:'unknown',reason:'Price limit touched; full input consumption not established.'};
        out=received;
        gasEstimate=estimate.toString();
      } else {
        const [offset,length,spent,received]=words(await call(venue.target,'0x5509a1ac'+uint(amount)+uint(64)+uint(1)+enc(from)+enc(to)+uint(route)+enc(venue.factory)),4);
        if(offset!==32n||length!==2n||spent!==amount) throw Error('Unexpected router path.');
        out=received;
      }
      if(!out) return {venue:venue.name,route:label,pool,state:'zero_output'};
      return {venue:venue.name,route:label,pool,state:'quoted',from,to,amountIn:amount.toString(),amountOut:out.toString(),...(gasEstimate?{quoterGasUnits:gasEstimate}:{})};
    } catch { return {venue:venue.name,route:label,state:'unknown',reason:'Read failed or returned invalid data.'}; }
  }));
  const quote=rows.filter(x=>x.state==='quoted').reduce((a,b)=>a===null||BigInt(b.amountOut)>BigInt(a.amountOut)?b:a,null);
  return {quote,rows};
}

export async function inspect({token,amount,gas='',other='0',buffer='0',venueIds=['uniswap','aerodrome'],send,now=Date.now}) {
  if (!Array.isArray(venueIds) || venueIds.length<2 || new Set(venueIds).size!==venueIds.length || venueIds.some(id=>!venues.some(v=>v.id===id))) throw Error('Invalid DEX selection. Select at least two distinct supported DEXs.');
  const requested=venueIds.map(id=>venues.find(v=>v.id===id));
  const selected=requested.filter(v=>!v.evidenceOnly);
  if(selected.length<2) throw Error('Invalid DEX selection. Select at least two route venues.');
  if (!isAddress(token) || [ZERO,USDC].includes(token.toLowerCase())) throw Error('Enter a Base token contract address other than USDC.');
  token=token.toLowerCase();
  const input=units(amount,6), gasCost=String(gas).trim()===''?null:units(gas,6), otherCost=units(other,6), bps=units(buffer,2);
  if(input<=0n || bps>10000n) throw Error('Amount must be positive and buffer must be 0–100%.');
  const [chain,head]=await Promise.all([send('eth_chainId',[]),send('eth_getBlockByNumber',['latest',false])]);
  if (chain!=='0x2105') throw Error('RPC is not Base mainnet.');
  const b=blockInfo(head,now);
  const calls=new Map();
  let active=0;
  const queue=[];
  const drain=()=>{
    while(active<6 && queue.length) {
      const {to,data,from,resolve,reject}=queue.shift();
      active++;
      Promise.resolve().then(()=>send('eth_call',[{to,data,...(from?{from}:{})},b.number]))
        .then(resolve,reject).finally(()=>{active--;drain();});
    }
  };
  const call=(to,data,from)=>{
    const key=to+data+(from||'');
    if (!calls.has(key)) {
      calls.set(key,new Promise((resolve,reject)=>queue.push({to,data,from,resolve,reject})));
      drain();
    }
    return calls.get(key);
  };
  const code=await send('eth_getCode',[token,b.number]);
  if (typeof code!=='string'||!/^0x(?:[\da-f]{2})+$/i.test(code)) throw Error('No token contract at this address on Base.');
  let decimals=null;
  try { const [n]=words(await call(token,'0x313ce567'),1); if(n<=36n) decimals=Number(n); } catch { /* raw units remain authoritative */ }
  const buyByVenue=new Map(await Promise.all(selected.map(async venue=>[venue.id,await best(venue,USDC,token,input,call)])));
  const evidence=Promise.all(requested.filter(v=>v.evidenceOnly).map(async v=>{
    const buy=(await fetchSpecial(v,USDC,token,input,call))[0];
    const sample=buy.state==='indicative'?buy.amountOut:[...buyByVenue.values()].find(x=>x.quote)?.quote.amountOut;
    const sell=sample || v.kind==='hanji' ? (await fetchSpecial(v,token,USDC,BigInt(sample??1),call))[0] : null;
    return {venue:v.name,buy,sell,ranked:false};
  }));
  const pairs=selected.flatMap(first=>selected.filter(second=>second!==first).map(second=>[first,second]));
  const directions=await Promise.all(pairs.map(async([first,second])=>{
    const {quote:buy,rows:buys}=buyByVenue.get(first.id);
    const {quote:sell,rows:sells}=buy ? await best(second,token,USDC,BigInt(buy.amountOut),call) : {quote:null,rows:[]};
    const coverage=[...buys.map(x=>({...x,leg:'buy'})),...sells.map(x=>({...x,leg:'sell'}))];
    const complete=coverage.every(x=>x.state!=='unknown');
    const calc=sell?calculate(input,BigInt(sell.amountOut),gasCost,otherCost,bps):null;
    const status=!complete||calc?.net==null?'unverified':calc.net>0n?'estimated_positive':calc.net<0n?'estimated_negative':'estimated_break_even';
    return {from:first.name,to:second.name,status,buy,sell,coverage,gross:calc?.gross.toString()??null,haircut:calc?.haircut.toString()??null,net:complete?(calc?.net?.toString()??null):null};
  }));
  const venueEvidence=await evidence;
  const end=blockInfo(await send('eth_getBlockByNumber',[b.number,false]),now);
  if(end.number!==b.number || end.hash!==b.hash) throw Error('Block hash changed during quoting. Retry.');
  return {schemaVersion:1,network:{name:'Base',chainId:8453},token:{address:token,decimals},quoteAsset:{symbol:'USDC',address:USDC,decimals:6},
    block:b,observedAt:new Date(now()).toISOString(),amount:input.toString(),gas:gasCost?.toString()??null,other:otherCost.toString(),bufferBps:bps.toString(),executionVerified:false,venueIds,directions,venueEvidence};
}
