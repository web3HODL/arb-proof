import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../docs/engine.mjs';
const { WETH, USDC, inspect }=engine;
const P='0x0000000000000000000000000000000000000123';
const QUICK='0x23e0583a3a000d567bb3848115065c1890d87fb5';
const SOLID='0x70fe4a44ea505cfa3a57b95cf2862d4fd5f0f687';
const word=n=>BigInt.asUintN(256,BigInt(n)).toString(16).padStart(64,'0');
const pack=(...n)=>'0x'+n.map(word).join('');
const now=()=>1700000010000;
function provider({partial=false,badPrice=false,badSolidPrice=false,badSolidTick=false,badSolidLiquidity=false}={}) {
  return async(method,args)=>{
    if(method==='eth_chainId') return '0x2105';
    if(method==='eth_getBlockByNumber') return {number:'0x123',hash:'0x'+'ab'.repeat(32),timestamp:'0x6553f100'};
    if(method==='eth_getCode') return '0x60';
    const [{to,data}]=args, selector=data.slice(0,10);
    if(selector==='0x313ce567')return pack(18);
    if(selector==='0xd9a641e1')return pack(P);
    if(to===QUICK) {
      assert.equal(selector,'0xe94764c4'); assert.equal(data.slice(138,202),word(0));
      const amt=BigInt('0x'+data.slice(202,266));
      return pack(amt===1000000n?10n:1000200n,partial?amt-1n:amt,badPrice?0:1n<<96n,1,123,200);
    }
    if(to===SOLID) return pack(data.endsWith(word(10))?P:0);
    if(to===P&&selector==='0x0dfe1681')return pack(WETH);
    if(to===P&&selector==='0xd21220a7')return pack(USDC);
    if(to===P&&selector==='0x5d41514b'){
      const a=BigInt('0x'+data.slice(74,138));
      const state=[badSolidPrice?0:1n<<96n,badSolidTick?1n<<24n:0,badSolidLiquidity?1n<<128n:100];
      return data.slice(10,74)===word(1)?pack(a,-1000100,...state):pack(-11,a,...state);
    }
    throw Error('unexpected');
  };
}
const opts={token:WETH,amount:'1',gas:'0.00005',venueIds:['quick','solid'],now};
test('all requested venues appear without marking evidence-only venues as trade routes',()=>{
  assert.equal(engine.DEXES.length,10);
  assert.deepEqual(engine.DEXES.filter(x=>x.evidenceOnly).map(x=>x.id).sort(),['hanji','kipseli']);
});
test('uses QuickSwap tuple order and Solidly signed deltas',async()=>{
  const r=await inspect({...opts,send:provider()});
  assert.equal(r.directions[0].buy.amountOut,'10');
  assert.equal(r.directions[0].sell.amountOut,'1000100');
  assert.equal(r.directions[0].net,'50');
  assert.equal(r.directions[1].sell.amountOut,'1000200');
});
test('a partial QuickSwap exact-input fill cannot be used for either leg',async()=>{
  const r=await inspect({...opts,send:provider({partial:true})});
  assert.equal(r.directions[0].buy,null);
  assert.equal(r.directions[1].sell,null);
  assert.ok(r.directions.every(x=>x.status==='unverified'));
});
test('malformed post-swap price cannot be ranked',async()=>{
  const r=await inspect({...opts,send:provider({badPrice:true})});
  assert.equal(r.directions[0].buy,null);
  assert.equal(r.directions[1].sell,null);
});
test('malformed Solidly post-swap state cannot be ranked',async t=>{
  for(const name of ['badSolidPrice','badSolidTick','badSolidLiquidity']) await t.test(name,async()=>{
    const r=await inspect({...opts,send:provider({[name]:true})});
    assert.equal(r.directions[0].sell,null);
    assert.equal(r.directions[1].buy,null);
    assert.ok(r.directions.flatMap(x=>x.coverage).filter(x=>x.venue==='Solidly V3').every(x=>x.state!=='quoted'));
  });
});
