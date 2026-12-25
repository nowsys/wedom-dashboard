(() => {
  const status = document.querySelector('#t-status');
  const body = document.querySelector('#t-body');
  const money = x => x == null ? '—' : x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const date = t => new Date(t).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false});
  const colors = ['#65adff','#2dd4bf'];
  const position = p => p ? (p.qty>0?'롱 ':'숏 ')+Math.abs(p.qty)+' @ '+money(p.entry_price) : '대기';
  const ret = x => x==null?'평가 보류':((x-10000)/100).toFixed(2)+'%';
  function chart(d) {
    const rows=[[d.start,10000,10000],...d.curve].slice(-168);
    if(rows.length<2) return '';
    const values=rows.flatMap(r=>r.slice(1));
    const lo=Math.min(...values)-1, hi=Math.max(...values)+1;
    const span=rows.at(-1)[0]-rows[0][0] || 1;
    const y=x=>145-130*(x-lo)/(hi-lo);
    return '<div class="card" style="margin-top:14px"><div class="label">평가자산 추이 · 시간별 최근 7일 이내 · USDT</div>'+
      '<svg viewBox="0 0 720 170" style="width:100%;max-height:210px" aria-label="모의 계좌 자산 추이">'+
      [hi,(lo+hi)/2,lo].map(v=>'<text fill="#93a1b5" y="'+(y(v)+5)+'">'+money(v)+'</text><path stroke="#253041" d="M90 '+y(v)+'H710"/>').join('')+
      colors.map((c,i)=>'<polyline fill="none" stroke="'+c+'" stroke-width="3" '+(i?'stroke-dasharray="7 5"':'')+' points="'+rows.map(r=>(90+620*(r[0]-rows[0][0])/span)+','+y(r[i+1])).join(' ')+'"/>').join('')+
      '</svg><div class="sub">'+date(rows[0][0])+' ~ '+date(rows.at(-1)[0])+' KST · 동일 값은 겹쳐 표시</div></div>';
  }
  function show(d) {
    const old=d.existing;
    const stale=Math.abs(Date.now()-d.at)>60000 || Math.abs(Date.now()-old.at)>60000 || !old.connected;
    const warn=stale || d.accounts.some(a=>!a.ready || a.equity==null || a.halted);
    status.style.color=warn?'var(--accent)':'var(--up)';
    status.textContent=(stale?'시세 지연 · 마지막 기록':warn?'시세 또는 평가 확인 필요':'연결 정상')+' · '+date(d.at)+' KST · 15초마다 조회';
    const cards=d.accounts.map((a,i)=>`<article class="card">
      <b style="color:${colors[i]}">${i?55:40}/20</b>　<span class="label">${a.halted?'중단':a.frozen.length?'동결':a.equity==null?'평가 보류':a.ready?'모의 계좌':'시세 대기'}</span>
      <div style="font-size:26px;font-weight:750;margin:8px 0">${money(a.equity)} <small class="label">USDT</small>　<span class="ret ${a.equity==null?'':a.equity>=10000?'up':'down'}">${ret(a.equity)}</span></div>
      <div class="note">신호 ${a.signals} · 체결 ${a.fills} · 관측 최대 낙폭 ${d.dd[i].toFixed(2)}%<br>수수료 ${money(a.fees)} · 펀딩 ${money(a.funding)} · 연결 공백 ${a.gaps}회</div>
      <table><thead><tr><th>종목</th><th>포지션</th><th>롱 / 숏 진입선<br>보유 시 청산선</th></tr></thead><tbody>
      ${Object.entries(a.levels).map(([k,l])=>{const p=a.positions[k];return `<tr><td>${k.slice(0,-4)}</td><td>${position(p)}</td><td>${p?money(p.qty>0?l.exit_lower:l.exit_upper):money(l.upper)+' / '+money(l.lower)}</td></tr>`}).join('')}</tbody></table>
    </article>`).join('');
    body.innerHTML=`<div class="sub">공통 시작 ${date(d.start)} KST · 각 10,000 USDT · 무포지션 출발</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,410px),1fr));gap:12px;margin-top:12px">${cards}</div>
      ${chart(d)}<p class="note">최근 모의 체결<br>${d.recent.slice().reverse().map(r=>date(r.at)+' · '+r.n+'/20 · '+r.symbol+' '+(r.qty>0?'매수 ':'매도 ')+Math.abs(r.qty)+' @ '+money(r.price)).join('<br>')||'공통 시작 이후 체결 없음'}</p>
      <div class="card"><b>기존 40/20 · 비교 집계 제외</b><p>${money(old.equity)} USDT · ${ret(old.equity)} · 체결 ${old.fills}건</p>
      <div class="sub">${Object.entries(old.positions).map(([k,p])=>k.slice(0,-4)+' '+position(p)).join(' · ')||'보유 포지션 없음'}</div>
      <div class="note">기존 계좌는 과거 동결 중 ETH와 SOL의 청산선 통과가 반영되지 않았습니다. 모든 수치는 모의 운용 결과입니다.</div></div>`;
  }
  async function refresh(){
    try {
      const r=await fetch('/api/turtle',{cache:'no-store',signal:AbortSignal.timeout(10000)});
      if(!r.ok) throw Error();
      show(await r.json());
    } catch {
      status.style.color='var(--accent)';
      status.textContent='비교 데이터 수신 지연 · 15초 후 다시 조회합니다.';
      body.replaceChildren();
    }
  }
  refresh();setInterval(refresh,15000);
})();
