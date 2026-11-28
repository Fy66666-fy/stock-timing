/* 择时看板前端：读静态 signals.json，渲染信号/持仓/买卖点。
   买卖点 = 规则触发提示，非投资建议，需人工确认。 */

const $ = id => document.getElementById(id);
const fmt = (n, d=2) => (n===null||n===undefined||isNaN(n)) ? '—' : Number(n).toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d});
const sgn = (n, d=2) => (n>0?'+':'') + fmt(n,d);
const cls = n => n>0?'up':(n<0?'down':'');
let DATA = null;

fetch('signals.json?t='+Date.now()).then(r=>r.json()).then(d=>{ DATA=d; render(d); })
  .catch(e=>{ $('asof').textContent='数据加载失败：'+e.message+'（请先运行 app/build_signals.py）'; });

function render(d){
  $('rv').textContent = d.rule_version;
  $('asof').textContent = `信号日 ${d.as_of} ｜ 行情 ${d.ranking_as_of} ｜ 生成 ${d._generated}`;
  // 排序
  $('rdate').textContent = d.ranking_as_of||'—';
  $('rank').innerHTML = d.ranking.map((x,i)=>`<tr><td>${i+1}</td><td>${x.name}<br><span style="color:var(--sub)">${x.symbol}</span>${(x.vetoes&&x.vetoes.length)?`<br><span class="pill warn">${x.vetoes.join('；')}</span>`:''}${x.link_jump_note?`<br><span class="pill warn">${x.link_jump_note}</span>`:''}</td>
    <td class="${cls(x.mom20)}">${sgn(x.mom20)}%</td>
    <td class="${cls(x.accel5)}">${sgn(x.accel5)}%</td></tr>`).join('');
  $('rnote').textContent = d.ranking_note||'';
  const g=d.gate_context;
  if(g){
    $('gctx').style.display='block';
    $('gctxline').textContent = `上证 ${fmt(g.idx_close)} / MA60 ${g.ma60??'—'} ｜ gate=${g.gate?'开(半仓)':'关(满仓)'} ｜ ${g.idx_date} 单日 ${sgn(g.idx_ret_1d_pct??0)}%`+
      (g.surge_trigger?` ｜ ⚡急涨触发(≥${g.trigger_pct*100}%)`:'');
    $('gctxresp').textContent = g.surge_trigger ? (g.response_note||'') :
      `无急涨触发。周度执行日 ${g.next_weekly||'—'}｜T+1 ${g.next_t1||'—'}`;
  }

  // 信号面板
  const st=d.sentiment||{}, ma=d.macro||{}, va=d.valuation||{}, ms=d.model_signal||{};
  const b=parseFloat(st.breadth_pct);
  $('breadth').textContent = isNaN(b)?'—':fmt(b,1)+'%';
  $('breadthbar').style.width = isNaN(b)?'0%':Math.min(100,Math.max(0,b))+'%';
  $('phase').textContent = st.phase||'—';
  $('limit').textContent = `${st.limit_up??'—'} / ${st.limit_down??'—'}`;
  $('hstreak').textContent = st.hstreak??'—';
  $('pmi').textContent = `${ma.pmi??'—'} / ${ma.pmi_hightech??'—'}`;
  $('m2').textContent = `${ma.m2_yoy??'—'}% / ${ma.tsf_m2_gap??'—'}%`;
  $('pe').textContent = `${va.pe??'—'} / ${(va.pe_note||'').match(/分位([\d.]+)%/)?.[1]??'—'}%`;
  $('msig').textContent = `${ms.direction??'—'} ${ms.score??''} (${ms.date??'—'})`;

  // 买卖点（规则触发提示）
  renderBPoints(d);
  // 我的持仓
  renderMy();
}

function drawChart(series){
  if(!series||series.length<2) return;
  const vals=series.map(x=>x.nav), lo=Math.min(...vals), hi=Math.max(...vals), span=(hi-lo)||1;
  const W=400,H=150,pad=6;
  const pts=series.map((x,i)=>{
    const px=pad+i/(series.length-1)*(W-2*pad);
    const py=pad+(1-(x.nav-lo)/span)*(H-2*pad);
    return `${px.toFixed(1)},${py.toFixed(1)}`;
  }).join(' ');
  $('chart').innerHTML=`<polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2"/>`+
    `<text x="6" y="14" font-size="10" fill="var(--sub)">${fmt(hi,0)}</text>`+
    `<text x="6" y="144" font-size="10" fill="var(--sub)">${fmt(lo,0)}</text>`;
}

/* 买卖点：与 v22/v23 引擎语义同源（floor/溢价/gate/急涨触发，pwa_lib 同参）。 */
function renderBPoints(d){
  const items=[];
  const top2=d.model_top2 && d.model_top2.length ? d.model_top2 : (d.ranking||[]).slice(0,2);
  const g=d.gate_context||{};
  if(g.surge_trigger){
    items.push({t:'⚡ v23 事件放闸',r:`${g.idx_date} 上证单日 ${sgn(g.idx_ret_1d_pct??0)}%（≥${g.trigger_pct*100}%）且 gate=${g.gate?'开':'关'}。${g.response_note||''} 放闸=加仓现有持仓至95%等分、不换标的。`});
  }
  const b=parseFloat((d.sentiment||{}).breadth_pct);
  if(!isNaN(b) && b<20) items.push({t:'🛡️ 广度参考（普跌）',r:`市场广度 ${fmt(b,1)}%（<20%）。参考信息：日频广度对次日分隔力弱（EMO-01 已证伪），不进判定链。`});
  if(!isNaN(b) && b>80) items.push({t:'⚡ 广度参考（普涨）',r:`市场广度 ${fmt(b,1)}%（>80%）。参考信息：gate 周急涨日≥2.5% 触发 v23 放闸，否则模型于 ${g.next_weekly||'下周首日'} 换仓响应。`});
  for(const x of top2) items.push({t:`关注 ${x.name} (${x.symbol})`,r:`引擎会买的 top2：20日动量 ${sgn(x.mom20)}%（分红复权口径，已过 floor/溢价闸门）。周度执行日 ${g.next_weekly||'—'} 开盘成交。${x.link_jump_note?'⚠️ '+x.link_jump_note:''}`});
  if(d.action&&d.action!=='持有不动') items.push({t:'最近账本动作',r:`${d.action}（截至 ${d.as_of}）`});
  $('bpoints').innerHTML = items.length ? items.map(x=>`<div class="bp"><div class="t">${x.t}</div><div class="r">${x.r}</div></div>`).join('') : '当前无规则触发的提示。';
  $('bpnote').textContent='以上为规则信号提示，不构成投资建议；实际下单由你自行决定。';
}

/* 我的持仓（localStorage，仅本地） */
const KEY='paper_pwa_positions';
function loadMy(){ try{return JSON.parse(localStorage.getItem(KEY)||'[]')}catch(e){return []} }
function saveMy(v){ localStorage.setItem(KEY,JSON.stringify(v)); }
function addPos(){
  const sym=$('isym').value.trim(), shares=Number($('ishares').value), cost=Number($('icost').value), settle=$('isettle').value;
  if(!sym||!shares||!cost){alert('请填完整');return;}
  const v=loadMy(); v.push({sym,shares,cost,settle}); saveMy(v);
  $('isym').value=$('ishares').value=$('icost').value=''; renderMy();
}
function clearPos(){ if(confirm('清空本地持仓？')){saveMy([]);renderMy();} }
function renderMy(){
  const v=loadMy();
  $('mypos').innerHTML = v.length ? v.map((p,i)=>`${p.sym} ${fmt(p.shares,0)}份 @${fmt(p.cost,4)} (${p.settle}) <button class="secondary" style="width:auto;padding:2px 7px;margin:0" onclick="delMy(${i})">删</button>`).join('<br>') : '（未录入）';
}
function delMy(i){ const v=loadMy(); v.splice(i,1); saveMy(v); renderMy(); }
