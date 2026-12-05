import { DEXES, inspect, rpc, format, WETH } from './engine.mjs';

const get = id => document.getElementById(id);
const form = get('quote'), status = get('status'), panel = get('results'), download = get('export');
const money = v => v == null ? '—' : `${format(v,6)} USDC`;
const states = {
  estimated_positive:['Positive estimate · not execution proof','positive'],
  estimated_negative:['Negative estimate','negative'],
  estimated_break_even:['Break-even estimate','neutral'],
  unverified:['Unverified · no reliable net estimate','neutral'],
};
let report = null;

function el(tag, value='', cls='') {
  const node=document.createElement(tag);
  node.textContent=value;
  if(cls) node.className=cls;
  return node;
}
function row(list,key,value) { list.append(el('dt',key),el('dd',value)); }
function link(text,path) {
  const a=el('a',text);
  a.href=`https://basescan.org/${path}`;
  a.rel='noreferrer';
  a.target='_blank';
  return a;
}
function render(r) {
  const score=d=>d.net==null?null:BigInt(d.net);
  const sorted=[...r.directions].sort((a,b)=>{
    const x=score(a), y=score(b);
    if(x===null&&y===null) return Number(!!b.sell)-Number(!!a.sell);
    return x===null?1:y===null?-1:x===y?0:x>y?-1:1;
  });
  const more=el('details');
  if(sorted.length>6) more.append(el('summary',`Show ${sorted.length-6} additional comparisons`));
  for(const [i,d] of sorted.entries()) {
    const article=el('article');
    const title=el('h3',`${d.from} → ${d.to}`);
    const [label,kind]=states[d.status];
    const badge=el('span',label,'badge');
    badge.dataset.kind=kind;
    const list=el('dl');
    const bought=d.buy && (r.token.decimals===null ? `${d.buy.amountOut} raw units` : `${format(d.buy.amountOut,r.token.decimals)} tokens`);
    row(list,'Starting amount',money(r.amount));
    row(list,'Buy returns',bought||'—');
    row(list,'Sell returns',money(d.sell?.amountOut));
    if(d.buy?.conversion||d.sell?.conversion) row(list,'Additional step',d.buy?.conversion||d.sell?.conversion);
    row(list,'Before added costs',money(d.gross));
    row(list,'Network cost (entered)',money(r.gas));
    row(list,'Other costs (entered)',money(r.other));
    row(list,'Exit buffer',money(d.haircut));
    row(list,'Net estimate',money(d.net));
    const detail=el('details');
    const traces=el('ul');
    for (const q of d.coverage) {
      const li=el('li',`${q.leg} / ${q.venue} ${q.route}: ${q.state.replaceAll('_',' ')}${q.reason?' — '+q.reason:''}`);
      if(q.pool) li.append(' · ',link('pool',`address/${q.pool}`));
      if(q.state==='quoted') li.append(` · ${q.amountIn} → ${q.amountOut} raw units`);
      if(q.assumption) li.append(` · ${q.assumption}`);
      traces.append(li);
    }
    detail.append(el('summary',`Inspect ${d.coverage.length} pool checks`),traces);
    article.append(title,badge,list,detail);
    (i<6?panel:more).append(article);
  }
  if(sorted.length>6) panel.append(more);
  if(r.venueEvidence.length) {
    const article=el('article');
    article.append(el('h3','Venue checks · excluded from ranking'));
    const list=el('ul');
    for(const entry of r.venueEvidence) for(const side of ['buy','sell']) {
      const q=entry[side];
      if(!q) continue;
      const out=q.state==='indicative' ? ` · ${side==='sell'?money(q.amountOut):r.token.decimals===null?`${q.amountOut} raw units`:`${format(q.amountOut,r.token.decimals)} tokens`}`:'';
      list.append(el('li',`${entry.venue} ${side}: ${q.state.replaceAll('_',' ')}${out}${q.reason?' — '+q.reason:''}`));
    }
    article.append(list);
    panel.append(article);
  }
  const b=el('p','','snapshot');
  b.append('Base block ',link(BigInt(r.block.number).toString(),`block/${BigInt(r.block.number)}`),
    ` · ${new Date(r.block.timestamp).toISOString()} · hash ${r.block.hash}`);
  panel.append(b);
}

form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(get('run').disabled) return;
  const data=Object.fromEntries(new FormData(form));
  const venueIds=new FormData(form).getAll('venue');
  get('run').disabled=true;
  get('example').disabled=true;
  const activeInputs=[...form.querySelectorAll('input,select')];
  activeInputs.forEach(e=>e.disabled=true);
  download.hidden=true;
  report=null;
  panel.replaceChildren();
  panel.setAttribute('aria-busy','true');
  status.classList.remove('error');
  status.textContent='Reading Base and quoting selected DEXs…';
  try {
    const r=await inspect({...data,venueIds,send:rpc(data.endpoint)});
    render(r);
    report={...r,rpc:data.endpoint};
    status.textContent=r.gas===null ? 'Quotes loaded. Enter total network cost for a net estimate.' : 'Snapshot loaded. Quotes are not binding.';
    download.hidden=false;
  } catch(e) {
    panel.replaceChildren();
    status.classList.add('error');
    status.textContent=`No reliable snapshot. ${e?.message||'Try again.'}`;
  } finally {
    activeInputs.forEach(e=>e.disabled=false);
    get('run').disabled=false;
    get('example').disabled=false;
    panel.setAttribute('aria-busy','false');
  }
});
form.addEventListener('input',()=>{
  if(!report) return;
  report=null; download.hidden=true; panel.replaceChildren();
  status.textContent='Inputs changed. Run a fresh quote.';
});
get('example').addEventListener('click',()=>{
  get('token').value=WETH;
  get('amount').value='100';
  get('gas').value='';
  get('other').value='0';
  get('buffer').value='0.5';
  get('gas').focus();
  status.textContent='WETH contract loaded. Enter both legs’ total network cost or run without a net estimate.';
  status.classList.remove('error');
  panel.replaceChildren();
  report=null;
  download.hidden=true;
});
download.addEventListener('click',()=>{
  if(!report) return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;
  a.download='arb-proof-evidence.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
});
for (const {id,name,note} of DEXES) {
  const label=el('label');
  const check=el('input');
  check.type='checkbox'; check.name='venue'; check.value=id;
  check.checked=true;
  const text=el('span',name);
  if(note) text.append(el('small',note));
  label.append(check,text);
  get('venues').append(label);
}
get('run').disabled=false;
get('example').disabled=false;
