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
  $('rank').innerHTML = d.ranking.map((x,i)=>`<tr><td>${i+1}</td><td>${x.name}<br><span style="color:var(--sub)">${x.symbol}</span></td>
    <td class="${cls(x.mom20)}">${sgn(x.mom20)}%</td>
    <td class="${cls(x.accel5)}">${sgn(x.accel5)}%</td></tr>`).join('');
  $('rnote').textContent = d.ranking_note||'';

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

/* 买卖点：基于当前排序与持仓的规则提示。
   - 若某持仓不在动量前2 → 提示"轮动调仓：卖出"
   - 若动量前2不在持仓 → 提示"轮动调仓：买入"
   - 若广度极低(<20%) → 提示"普跌：注意 gate 半仓"
   - 若广度极高(>80%) → 提示"普涨：注意踏空风险"
   仅提示，不自动执行。 */
function renderBPoints(d){
  const items=[];
  const b=parseFloat((d.sentiment||{}).breadth_pct);
  if(!isNaN(b) && b<20) items.push({t:'🛡️ 普跌预警',r:`市场广度 ${fmt(b,1)}%（<20%）。v16 规则：上证<MA60 时权益半仓。当前 gate=${d.gate}。`});
  if(!isNaN(b) && b>80) items.push({t:'⚡ 普涨提示',r:`市场广度 ${fmt(b,1)}%（>80%）。周频模型无法当日响应，注意踏空风险。`});
  for(const x of (d.ranking||[]).slice(0,2)) items.push({t:`关注 ${x.name} (${x.symbol})`,r:`动量前2：20日动量 ${sgn(x.mom20)}%，加速度 ${sgn(x.accel5)}%。规则在周首交易日换仓。信号日 ${d.ranking_as_of}。`});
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
