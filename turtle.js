(() => {
const $=id=>document.getElementById(id), H=3600000, colors=['#7cb7ff','#49dfbd'];
let data,days=7,quotes={},failed=false,series=[],hover;
const fmt=(v,n=2)=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:n,minimumFractionDigits:n}):'—';
const pct=v=>Number.isFinite(v)?(v>0?'+':'')+fmt(v)+'%':'—';
const ret=v=>Number.isFinite(v)?(v-10000)/100:null;
const date=t=>new Date(t+9*H).toISOString().slice(5,19).replace('T',' ');
const label=n=>n===40?'<strong>40/20</strong>':'<em>55/20</em>';
const table=(heads,rows)=>'<div class="scroll"><table><thead><tr>'+heads.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const stats=items=>'<div class="stats">'+items.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')+'</div>';
const age=t=>Math.max(0,Math.floor((Date.now()-t)/1000));
const fills=()=>[...new Map([...(data.history?.fills||[]),...data.recent].map(f=>[JSON.stringify(f),f])).values()].sort((a,b)=>a.at-b.at);
function performanceFor(a,n){
  const trades=fills().filter(f=>f.n===n);
  if(a.fills!==trades.length)return ['—','—'];
  let open={},closed=[];
  for(const f of trades){
    const p=open[f.symbol];
    if(!p){open[f.symbol]={qty:f.qty,price:f.price,pnl:0};continue}
    if(p.qty*f.qty>=0||Math.abs(f.qty)>Math.abs(p.qty)+1e-8)return ['—','—'];
    p.pnl-=(f.price-p.price)*f.qty;p.qty+=f.qty;
    if(Math.abs(p.qty)<1e-8){closed.push(p.pnl);delete open[f.symbol]}
  }
  const gain=closed.reduce((s,x)=>s+Math.max(x,0),0),loss=closed.reduce((s,x)=>s-Math.min(x,0),0);
  return [closed.length?fmt(100*closed.filter(x=>x>0).length/closed.length,1)+'%':'—',loss?fmt(gain/loss):'—'];
}
const baselineBp=4.5;
function slipStats(rows,strategy,action='all'){
  let count=0,total=0,notional=0,cost=0,over=0,invalid=0;
  const seen=new Set();
  for(const r of rows){
    if(r.strategy!==strategy||!r.fill||(action!=='all'&&r.action!==action)||seen.has(r.id))continue;
    const {price,qty}=r.fill;
    if(!['buy','sell'].includes(r.side)||![price,qty,r.reference].every(v=>Number.isFinite(v)&&v>0)){
      invalid++;continue;
    }
    seen.add(r.id);
    const amount=r.reference*qty;
    const loss=(price-r.reference)*qty*(r.side==='buy'?1:-1);
    const bp=loss/amount*10000;
    count++;total+=bp;notional+=amount;cost+=loss;
    if(bp>baselineBp+1e-8)over++;
  }
  if(!count)return {count,invalid};
  const weighted=cost/notional*10000;
  return {count,invalid,mean:total/count,weighted,over,delta:weighted-baselineBp,
    extra:cost-notional*baselineBp/10000};
}
function slippage(){
  if(!data)return;
  const feed=data.executions,box=$('slipRows'),note=$('slipNote');
  if(!feed||feed.start!==data.start){
    box.replaceChildren();note.textContent='신호·체결 데이터 연결 대기 중';return;
  }
  const signed=(v,unit)=> (v>=.005?'+':'')+fmt(Math.abs(v)<.005?0:v)+unit;
  const delta=(v,unit)=>'<span class="'+(v>=.005?'warn':v<=-.005?'ok':'')+'">'+signed(v,unit)+'</span>';
  const action=$('slipFilter').value;
  const summaries=['40','55','legacy'].map((key,i)=>{
    const rows=i===2?feed.legacy:feed.signals;
    const s=slipStats(rows,key,action);
    const expected=i===2?data.existing.fills:data.accounts[i].fills;
    const incomplete=slipStats(rows,key).count!==expected;
    return {...s,incomplete,title:i===2?'기존 40/20 · 참고':label(+key)};
  });
  const columns=['전략','체결','건별 평균','금액 가중평균','4.5 bp 대비','비용 차이','4.5 bp 초과'];
  const rows=summaries.map(s=>[s.title,s.count+'건',...(s.count?
    [signed(s.mean,' bp'),signed(s.weighted,' bp'),delta(s.delta,' bp'),delta(s.extra,' USDT'),s.over+' / '+s.count]:
    [s.invalid||s.incomplete?'자료 부족':'체결 대기','—','—','—','—'])]);
  const html=table(columns,rows);
  if(box.dataset.html!==html){box.innerHTML=html;box.dataset.html=html}
  const [a,b]=summaries;
  const lag=age(feed.at)>60||feed.counts.some((n,i)=>n!==data.accounts[i].signals);
  note.textContent=(lag?'동기화 지연 · ':'')+
    (a.count&&b.count?'금액 가중평균 차이 (55/20 − 40/20) '+signed(b.weighted-a.weighted,' bp'):'두 비교 계좌에 선택한 유형의 체결이 있어야 전략 간 차이를 계산합니다.')+
    (summaries.some(s=>s.incomplete||s.invalid)?' 일부 기록 누락 또는 동기화 중입니다. 확인된 체결만 집계합니다.':'');
}
$('slipFilter').onchange=slippage;

function records(){
  if(!data)return;
  const f=data.executions,filter=$('filter').value;
  const reason=k=>({stale_or_missing_book:'호가 지연·누락',scheduler_late:'처리 지연',insufficient_grid_quantity:'수량 부족',stale_marks:'표시가격 지연',margin_or_exposure:'증거금·노출 한도'}[k]||'미체결');
  const bp=v=>Number.isFinite(v)?'<span class="'+(v>0?'warn':'ok')+'">'+(v>0?'+':'')+fmt(v)+' bp</span>':'—';
  const tableFor=list=>{
    if(!list.length)return '<p>기록된 신호가 없습니다.</p>';
    return table(['신호 시각','전략','종목','주문','돌파선','신호가','모의 체결가','슬리피지','체결 / 요청 수량','수수료 (USDT)','상태'],list.slice().reverse().map(r=>{
      const v=r.fill;
      return [date(r.at),r.strategy==='legacy'?'기존 40/20':label(+r.strategy),r.symbol.slice(0,-4),
        (r.action==='entry'?'진입':'청산')+' · '+(r.side==='buy'?'매수':'매도'),fmt(r.level),fmt(r.reference),fmt(v?.price),bp(v?.bps),
        (v?v.qty:'—')+' / '+r.requested,fmt(v?.fee,4),v?(v.partial?'부분 체결':'체결')+' · '+v.delay+' ms':r.reason?reason(r.reason):'체결 미확인'];
    }))+'<details><summary>지연별 예상 체결 비교</summary><p>500 ms가 모의 계좌 반영 기준입니다. 100 ms와 1,000 ms는 비교 추정치이며, 예상가가 있어도 주문이 거절될 수 있습니다.</p>'+
      table(['시각','전략','종목','신호가','100 ms','500 ms','1,000 ms'],list.slice().reverse().map(r=>[date(r.at),r.strategy==='legacy'?'기존 40/20':label(+r.strategy),r.symbol.slice(0,-4),fmt(r.reference),...[100,500,1000].map(ms=>{
        const e=r.estimates[ms];return e?(e.reason?reason(e.reason):fmt(e.price)+' · '+bp(e.bps))+'<br><small>경과 '+e.delay+' ms</small>':'—';
      })]))+'</details>';
  };
  const status=$('feedStatus'),box=$('legacyBox');
  box.hidden=!f||filter!=='0';
  if(!f){
    delete $('trades').dataset.view;
    status.textContent='신호 상세 연동 대기 · 기존 체결 요약만 표시합니다.';
    const list=fills().filter(r=>filter==='0'||String(r.n)===filter);
    $('trades').innerHTML=list.length?table(['시각','전략','종목','체결가'],list.reverse().map(r=>[date(r.at),label(r.n),r.symbol,fmt(r.price)])):'';
    return;
  }
  const pending=f.counts.some((n,i)=>n!==data.accounts[i].signals);
  const lag=age(f.at)>60||pending;
  status.className=lag?'warn':'';
  status.textContent=(lag?'동기화 지연 · ':'')+date(f.at)+' KST · 비교 계좌 최근 80개 신호, 기존 계좌 최근 20개 신호까지 표시';
  const list=filter==='legacy'?f.legacy:f.signals.filter(r=>filter==='0'||filter===r.strategy);
  for(const [id,items] of [['trades',list],['legacyTrades',f.legacy]]){
    const node=$(id),html=tableFor(items);
    if(node.dataset.view!==JSON.stringify(items)||!node.querySelector('details')&&items.length){
      node.innerHTML=html;
      node.dataset.view=JSON.stringify(items);
    }
  }
}
function market(){
  if(!data)return;
  const lines=[],prices=[];
  const dist=(v,q)=>fmt(v)+(q?' ('+pct((v/q.last-1)*100)+')':'');
  for(const [i,a] of [...data.accounts,data.existing].entries()){
    for(const k of Object.keys(a.levels||a.positions)){
      const p=a.positions[k],l=a.levels?.[k],q=age(quotes[k]?.at||0)<45?quotes[k]:null;
      if(i===0&&q) prices.push(q.at);
      lines.push([i===2?'기존 40/20':label(i?55:40),k.slice(0,-4),fmt(q?.last),p?(p.qty>0?'롱 ':'숏 ')+Math.abs(p.qty):'대기',fmt(p?.entry_price),p&&q?fmt((q.mark-p.entry_price)*p.qty):'—',!l||p?'—':dist(l.upper,q),!l||p?'—':dist(l.lower,q),p&&l?dist(p.qty>0?l.exit_lower:l.exit_upper,q):'—']);
    }
  }
  $('quote').textContent=prices.length?'시세 '+prices.length+'/3 · '+date(Math.min(...prices)):'시세 수신 대기 · 기준가만 표시';
  $('levels').innerHTML=table(['전략','종목','현재가','포지션','진입가','평가손익','롱 돌파','숏 돌파','청산선'],lines);
}
function draw(){
  if(!data)return;
  const map=new Map();
  for(const row of [...(data.history?.curve||[]),...data.curve])map.set(Math.floor(row[0]/H),row);
  const from=Math.max(data.start,days?data.at-days*24*H:0);
  series=[...map.values()].filter(r=>r[0]>=from).sort((a,b)=>a[0]-b[0]);
  if(from===data.start)series.unshift([data.start,10000,10000]);
  const c=document.querySelector('canvas'),w=c.clientWidth,h=c.clientHeight,ctx=c.getContext('2d'),r=devicePixelRatio||1;
  c.width=w*r;c.height=h*r;ctx.scale(r,r);
  if(!series.length){$('coverage').textContent='평가 기록 대기 중';return}
  const first=series[0][0],last=series.at(-1)[0],span=last-first||1;
  const values=series.flatMap(row=>row.slice(1).map(ret));
  const lo=Math.min(...values,0)-.01,hi=Math.max(...values,0)+.01;
  const x=t=>62+(w-73)*(t-first)/span,y=v=>12+(h-44)*(hi-v)/(hi-lo);
  ctx.fillStyle='#a0afc1';ctx.font='11px system-ui';
  for(let j=0;j<=4;j++){
    const v=lo+(hi-lo)*j/4;
    ctx.fillText(fmt(v,hi-lo<.05?3:2)+'%',0,y(v)+4);
    ctx.strokeStyle='#29394a';ctx.beginPath();ctx.moveTo(62,y(v));ctx.lineTo(w-10,y(v));ctx.stroke();
  }
  ctx.fillText(date(first).slice(0,11),50,h-6);ctx.fillText(date(last).slice(0,11),w-82,h-6);
  let gaps=0;
  for(const i of [0,1]){
    ctx.beginPath();ctx.strokeStyle=colors[i];ctx.lineWidth=2.5;ctx.setLineDash(i?[7,6]:[]);
    series.forEach(([t,a,b],j)=>{
      const gap=j&&t-series[j-1][0]>(t<data.at-31*24*H?49:2)*H;
      if(!i&&gap)gaps++;
      ctx[!j||gap?'moveTo':'lineTo'](x(t),y(ret(i?b:a)));
    });ctx.stroke();
  }
  $('coverage').textContent=date(first)+' ~ '+date(last)+' · '+series.length+'개 관측값 · 동일 수익률은 겹쳐 표시됩니다. '+(gaps||first>from+2*H?'일부 구간이 비어 있습니다. ':'')+'장기 이력은 보관된 캐시 범위입니다.';
  c.onpointermove=e=>{
    const row=series.reduce((a,b)=>Math.abs(x(a[0])-e.offsetX)<Math.abs(x(b[0])-e.offsetX)?a:b);
    const tip=document.querySelector('output');tip.hidden=false;tip.style.left=Math.max(0,Math.min(w-150,e.offsetX))+'px';
    tip.textContent=date(row[0])+'\n40/20  '+pct(ret(row[1]))+'\n55/20  '+pct(ret(row[2]));
  };
  c.onpointerleave=()=>document.querySelector('output').hidden=true;
}
function render(){
  const d=data,o=d.existing,bt=[[210.89,-38.09,37.56,1.206,663],[229.69,-36.59,37.43,1.270,569]],rows=[];
  $('stamp').textContent='공통 시작 '+date(d.start)+' · 각 10,000 USDT · 무포지션 출발　/　최근 평가 '+date(d.at)+' KST';
  $('cards').innerHTML=d.accounts.map((a,i)=>{
    const n=i?55:40,[win,pf]=performanceFor(a,n),[total,dd,w,f,count]=bt[i];
    rows.push([label(n),'과거 검증',pct(total),pct(dd),fmt(w)+'%',fmt(f,3),count+'회 종료'],[label(n),'모의 운용',pct(ret(a.equity)),pct(d.dd[i]),win,pf,a.fills+'건 체결']);
    const state=a.halted?'중단':a.frozen.length?'동결':a.equity==null?'평가 보류':a.ready?'모의 운용':'시세 대기';
    return '<article><div class="row">'+label(n)+'<small>'+state+' · 신호 '+a.signals+' / 체결 '+a.fills+'</small></div><div class="big">'+fmt(a.equity)+' <small>USDT</small>　'+pct(ret(a.equity))+'</div>'+stats([['최대 낙폭',pct(d.dd[i])],['승률',win],['PF',pf],['수수료',fmt(a.fees)],['펀딩',fmt(a.funding)]])+'</article>';
  }).join('');
  $('back').innerHTML=table(['전략','구분','누적 수익률','최대 낙폭','승률','PF','거래'],rows);
  $('old').textContent=fmt(o.equity)+' USDT · '+pct(ret(o.equity))+' · 체결 '+o.fills+'건 · '+date(o.at);
  const events=(d.history?.events||[]).filter(x=>x[2]!=='signal').slice(-10).reverse();
  $('events').innerHTML=events.length?table(['관측 시각','전략','상태'],events.map(([t,n,k,v])=>[date(t),label(n),k==='gap'?'공백 '+v+'회':'정상 복귀'])):'<p>저장된 공백·복구 이력이 없습니다.</p>';
  market();records();draw();slippage();
}
function health(){
  const d=data,el=$('health');
  const warn=failed||!d||!d.existing.connected||age(d.at)>60||age(d.existing.at)>60||d.accounts.some(a=>!a.ready||a.halted||a.frozen.length||a.equity==null);
  el.textContent=failed?'수신 실패 · 마지막 기록':!d?'연결 중':warn?'지연 또는 평가 보류':'● 연결 정상';
  el.className=warn?'warn':'ok';
  if(d)$('system').innerHTML=stats([['비교 데이터',age(d.at)+'초 전'],['기존 계좌',age(d.existing.at)+'초 전'],['시세 연결',d.existing.connected?'연결':'중단'],...d.accounts.map((a,i)=>[(i?55:40)+'/20 공백',a.gaps+'회'])]);
}
async function update(){
  try{
    const r=await fetch('/api/turtle?history=1',{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error();
    data=await r.json();render();failed=false;
  }catch{failed=true;if(!data)$('stamp').textContent='모의 계좌 데이터를 기다리고 있습니다. 15초 후 다시 조회합니다.'}
  health();
}
const symbols=['BTCUSDT','ETHUSDT','SOLUSDT'];
async function prices(){
  await Promise.allSettled(symbols.map(async k=>{
    const r=await fetch('https://api.bybit.com/v5/market/tickers?category=linear&symbol='+k,{cache:'no-store',signal:AbortSignal.timeout(7500)});
    const d=await r.json(),q=d.result.list[0];
    if(d.retCode===0&&q.symbol===k&&+q.lastPrice>0&&+q.markPrice>0&&Math.abs(Date.now()-d.time)<45000)
      quotes[k]={at:d.time,last:+q.lastPrice,mark:+q.markPrice};
  }));
  market();
}
$('range').onclick=e=>{
  if(!e.target.matches('button'))return;
  days=+e.target.dataset.days;
  for(const b of $('range').children)b.setAttribute('aria-pressed',String(b===e.target));
  draw();
};
$('filter').onchange=records;
window.addEventListener('resize',draw);
update();prices();setInterval(update,15000);setInterval(prices,10000);setInterval(health,1000);
})();
