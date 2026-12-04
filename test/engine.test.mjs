import test from 'node:test';
import assert from 'node:assert/strict';
import { units, format, calculate, inspect, rpc, USDC, WETH, UNI, UNI_FACTORY, AERO, AERO_FACTORY } from '../docs/engine.mjs';

const w = n => BigInt(n).toString(16).padStart(64,'0');
const addr = a => a.slice(2).padStart(64,'0');
const pool = '0x0000000000000000000000000000000000000123';
const block = { number:'0x123', hash:'0x'+'ab'.repeat(32), timestamp:'0x6553f100' };
const now = () => 1700000010000;
function provider({ noSell=false, fail=false, reorg=false, extreme=false } = {}) {
  const calls = [];
  async function send(method, params) {
    calls.push([method,params]);
    if(method==='eth_chainId') return '0x2105';
    if(method==='eth_getBlockByNumber') return reorg && params[0]!=='latest' ? {...block,hash:'0x'+'cc'.repeat(32)} : block;
    if(method==='eth_getCode') return '0x6060';
    const [{to,data},tag]=params;
    assert.equal(method,'eth_call'); assert.equal(tag,block.number);
    if (to===WETH) return '0x'+w(18);
    if (to===UNI_FACTORY || to===AERO_FACTORY) return '0x'+(data.endsWith(w(500)) || data.endsWith(w(0)) ? addr(pool):w(0));
    if (to===UNI) {
      assert.equal(data.slice(0,10),'0xc6a5026a');
      const a = BigInt('0x'+data.slice(138,202));
      const buy=data.slice(10,74)===addr(USDC);
      assert.equal(a,buy?1000000n:400000000000000n);
      return '0x'+w(buy?500000000000000n:900000n)+w(extreme?4295128740n:1n<<96n)+w(1)+w(90000);
    }
    if(to===AERO){
      assert.equal(data.slice(0,10),'0x5509a1ac');
      assert.equal(data.slice(394,458),addr(AERO_FACTORY));
      const a=BigInt('0x'+data.slice(10,74));
      const buy=data.slice(202,266)===addr(USDC);
      assert.equal(a,buy?1000000n:500000000000000n);
      if(!buy && fail) throw new Error('RPC offline');
      return '0x'+w(32)+w(2)+w(a)+w(buy?400000000000000n:noSell?0n:1010000n);
    }
    throw new Error(`Unexpected contract ${to}`);
  }
  return { send, calls };
}
const opts = { token:WETH, amount:'1', gas:'0.005', other:'0', buffer:'0.5' };

test('decimal arithmetic is exact and rejects rounding or scientific notation',()=>{
  assert.equal(units('123456789012345.000001',6),123456789012345000001n);
  assert.equal(format(-1250000n,6),'-1.25');
  for(const s of ['1e6','1.0000001','-1','1,000','Infinity']) assert.throws(()=>units(s,6));
});
test('subtract gas, extras and round the output haircut up',()=>{
  assert.deepEqual(calculate(1000000n,1010001n,5000n,100n,50n),{gross:10001n,haircut:5051n,net:-150n});
  assert.equal(calculate(100n,120n,null,0n,0n).net,null);
});
test('uses real leg quantities and same pinned block in both directions',async()=>{
  const p=provider();
  const r=await inspect({...opts,send:p.send,now});
  assert.equal(r.directions[0].buy.amountOut,'500000000000000');
  assert.equal(r.directions[0].sell.amountIn,r.directions[0].buy.amountOut);
  assert.equal(r.directions[0].sell.amountOut,'1010000');
  assert.equal(r.directions[0].net,'-50');
  assert.equal(r.directions[1].sell.amountOut,'900000');
  assert.equal(r.network.chainId,8453);
  assert.equal(r.executionVerified,false);
  assert.doesNotThrow(()=>JSON.stringify(r));
});
test('zero exit, transport failure and missing costs never count as a profitable estimate',async()=>{
  const zero=await inspect({...opts,send:provider({noSell:true}).send,now});
  assert.equal(zero.directions[0].status,'unverified');
  assert.equal(zero.directions[0].sell,null);
  const broken=await inspect({...opts,send:provider({fail:true}).send,now});
  assert.equal(broken.directions[0].status,'unverified');
  assert.ok(broken.directions[0].coverage.some(x=>x.state==='unknown'));
  const noCost=await inspect({...opts,gas:'',send:provider().send,now});
  assert.equal(noCost.directions[0].net,null);
  assert.equal(noCost.directions[0].status,'unverified');
});
test('both stale and changed snapshots fail closed; V3 extreme-price fills are not quoted',async()=>{
  await assert.rejects(inspect({...opts,send:provider({reorg:true}).send,now}),/changed/);
  await assert.rejects(inspect({...opts,send:provider().send,now:()=>now()+120000}),/stale/);
  const x=await inspect({...opts,send:provider({extreme:true}).send,now});
  assert.equal(x.directions[0].buy,null);
  assert.equal(x.directions[1].sell,null);
});
test('invalid address is rejected before attempting to send data',async()=>{
  const p=provider();
  for (const token of ['https://invalid', '0x'+'b'.repeat(64), '0x'+'0'.repeat(40)]) {
    await assert.rejects(inspect({...opts,token,send:p.send,now}),/address/);
  }
  assert.equal(p.calls.length,0);
});
test('RPC never forwards credentials, rejects wrong response id and discards remote message',async()=>{
  const f=async(_url, init)=>{assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');
    return {ok:true,json:async()=>({jsonrpc:'2.0',id:900,result:'0x2105'})};};
  await assert.rejects(rpc('https://base-rpc.publicnode.com',f)('eth_chainId',[]),/response/);
});
