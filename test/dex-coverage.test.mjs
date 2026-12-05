import test from 'node:test';
import assert from 'node:assert/strict';
import { inspect, USDC, WETH } from '../docs/engine.mjs';
const PFACT='0x0bfbcf9fa4f9c56b0f40a671ad40e0805a091865';
const PQUOTE='0xb048bbc1ee6b733fffcfb9e9cef7375518e25997';
const LPOOL='0x0000efc4ec03a7c47d3a38a9be7ff1d52dd01b99';
const enc=(n)=>BigInt(n).toString(16).padStart(64,'0');
const nil='0'.repeat(64);
const tag={number:'0x001',hash:'0x'+'31'.repeat(32),timestamp:'0x6553f100'};
const now=()=>1700000010000;
function provider(log,badTicks=false) { return async (method,args)=>{
  if(method==='eth_chainId') return '0x2105';
  if(method==='eth_getBlockByNumber') return tag;
  if(method==='eth_getCode') return '0x6060';
  const [{to,data},block]=args;
  assert.equal(method,'eth_call'); assert.equal(block,tag.number);
  log.push([to,data]);
  if(to===PFACT) return '0x'+(data.endsWith(enc(500))?enc(993):nil);
  if(to===PQUOTE) {
    assert.equal(data.slice(0,10),'0xc6a5026a');
    const buy=data.slice(10,74)===enc(USDC);
    assert.equal(BigInt('0x'+data.slice(138,202)),buy?1000000n:500000000000000n);
    return '0x'+enc(buy?510000000000000n:993000n)+enc(1n<<96n)+enc(badTicks?1n<<32n:1)+enc(90000);
  }
  if(to===LPOOL) {
    if(data==='0xc1599bd9') return '0x'+nil;
    if(data==='0x45b3fe42') return '0x'+enc(USDC);
    if(data==='0x5c975abb') return '0x'+nil;
    assert.equal(data.slice(0,10),'0x12be4fe0');
    const buy=data.slice(10,74)===enc(USDC);
    assert.equal(data.slice(buy?74:10,buy?138:74),nil);
    assert.equal(BigInt('0x'+data.slice(138,202)),buy?1000000n:510000000000000n);
    return '0x'+enc(buy?500000000000000n:994000n);
  }
  if(to===WETH) return '0x'+enc(18);
  throw Error('unexpected RPC call');
}; }

test('selects Pancake and LunarBase and carries exact WETH amounts across native conversion',async()=>{
  const log=[];
  const r=await inspect({token:WETH,amount:'1',gas:'0.01',venueIds:['pancake','lunar'],send:provider(log),now});
  assert.equal(r.directions.length,2);
  const [arb,reverse]=r.directions;
  assert.equal(arb.from,'PancakeSwap V3'); assert.equal(arb.to,'LunarBase');
  assert.equal(arb.buy.amountOut,arb.sell.amountIn);
  assert.equal(arb.sell.amountOut,'994000');
  assert.equal(arb.net,'-16000');
  assert.equal(arb.sell.conversion,'unwrap WETH → native ETH');
  assert.equal(reverse.buy.conversion,'wrap native ETH → WETH');
  assert.equal(reverse.sell.amountOut,'993000');
  assert.equal(r.executionVerified,false);
});
test('malformed Pancake V3 tick count cannot be ranked',async()=>{
  const r=await inspect({token:WETH,amount:'1',gas:'0.01',venueIds:['pancake','lunar'],send:provider([],true),now});
  assert.equal(r.directions[0].buy,null);
  assert.equal(r.directions[1].sell,null);
});

test('rejects invalid or repeated DEX selections before network work',async()=>{
  let requests=0; const send=()=>{requests++;throw Error('network reached');};
  for(const venueIds of [['pancake'],['pancake','pancake'],['pancake','fake']]) {
    await assert.rejects(inspect({token:WETH,amount:'1',venueIds,send,now}),/DEX selection/);
  }
  assert.equal(requests,0);
});
