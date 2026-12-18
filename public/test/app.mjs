import { h, clear } from './lib/dom.mjs';
import { createStore } from './lib/store.mjs';
import widgets from './widgets/registry.mjs';
import { buildDashboard, sampleView, kstDateKey, kstMonthKey, monthShift, yearOptions } from './model.mjs';
import { sanitizeState } from '../persistence.mjs';
import { loadDashboardState, setMergeHandler } from '../sync.mjs';
import { installSyncBanner } from '../sync-banner.mjs';
import { openEditDialog } from './dialogs/edit-dialog.mjs';
import { openImportDialog } from './dialogs/import-dialog.mjs';
import { openSettings } from './settings/index.mjs';

const $ = (s) => document.querySelector(s);
const root = $('#app'), statusEl = $('#sync-status');
let month = kstMonthKey(), sample = false, store;
async function boot() {
  $('#loading').hidden = false; $('#gate').hidden = true; root.hidden = true;
  let result;
  try { result = await loadDashboardState(); } catch { result = { status: 'error' }; }
  $('#loading').hidden = true;
  if (result.status !== 'ok') {
    const messages = { unauthenticated: '로그인이 필요합니다', forbidden: '관리자 권한이 필요합니다', error: '불러오지 못했습니다' };
    $('#gate-text').textContent = messages[result.status] || messages.error; $('#retry').hidden = result.status !== 'error'; $('#gate').hidden = false; return;
  }
  store = createStore({ initial: sanitizeState(result.state), statusEl });
  root.hidden = false; mountHeader(); render(); store.subscribe(render); setMergeHandler((merged) => store.replace(merged));
}
function mountHeader() {
  const title = $('#title-area'), nav = $('#month-nav'), actions = $('#actions');
  title.append(h('h1', {}, '가계부 대시보드'), h('span', { id: 'sample-badge', class: 'notice', hidden: true }, '샘플 데이터'));
  const year = Number(month.slice(0, 4)), years = yearOptions(store.get(), kstDateKey(), month);
  const yearSelect = h('select', { 'aria-label': '연도', onchange: e => changeMonth(Number(e.target.value), Number(month.slice(5))) }, years.map(y => h('option', { value: y, selected: y === year }, `${y}년`)));
  const monthSelect = h('select', { 'aria-label': '월', onchange: e => changeMonth(Number(month.slice(0,4)), Number(e.target.value)) }, Array.from({length:12},(_,i)=>h('option',{value:i+1,selected:i+1===Number(month.slice(5))},`${i+1}월`)));
  nav.append(h('button',{class:'btn',type:'button','aria-label':'이전 달',onclick:()=>setMonth(monthShift(month,-1))},'‹'),yearSelect,monthSelect,h('button',{class:'btn',type:'button','aria-label':'다음 달',onclick:()=>setMonth(monthShift(month,1))},'›'));
  const toggle = h('button',{class:'btn btn-secondary',type:'button','aria-pressed':'false',onclick:e=>{sample=!sample;e.currentTarget.setAttribute('aria-pressed',String(sample));render()}},'샘플 보기');
  const add = h('button',{class:'btn btn-primary',type:'button',onclick:()=>openEditDialog(store,null)},'결제 추가');
  const file = h('input',{type:'file',accept:'.csv,text/csv,.txt',hidden:true,onchange:async e=>{const f=e.target.files[0];e.target.value='';if(!f||sample)return;const result=await openImportDialog(store,f);if(result?.notice){const n=$('#import-notice');n.textContent=result.notice;n.hidden=false}const dates=store.get().transactions.filter(t=>t.type==='expense').map(t=>t.date.slice(0,7)).sort();if(dates.length)setMonth(dates.at(-1));}});
  const upload=h('button',{class:'btn btn-secondary',type:'button',onclick:()=>!sample&&file.click()},'업로드');
  const settings=h('button',{class:'btn',type:'button','aria-label':'설정',onclick:()=>openSettings(store,ctx())},'⚙'); actions.append(toggle,add,upload,file,settings);
  function changeMonth(y,m){setMonth(`${y}-${String(m).padStart(2,'0')}`)}
}
function setMonth(value){month=value;const selects=$('#month-nav').querySelectorAll('select');refreshYears(selects[0]);selects[0].value=month.slice(0,4);selects[1].value=Number(month.slice(5));render()}
function refreshYears(select){const years=yearOptions(store.get(),kstDateKey(),month);if(years.join()===[...select.options].map(o=>o.value).join())return;select.replaceChildren(...years.map(y=>h('option',{value:y},`${y}년`)))}
function ctx(){return {month,todayKey:kstDateKey(),sample,view:sample?sampleView():buildDashboard(store.get(),month,kstDateKey()),store,openers:{edit:id=>openEditDialog(store,id),allocation:()=>openSettings(store,ctx())}}}
function render(){if(!store)return;const context=ctx();$('#sample-badge').hidden=!sample;$('#actions').querySelectorAll('button').forEach((b,i)=>{if(i>0)b.disabled=sample});$('.btn-primary').disabled=sample;for(const widget of widgets){const area=$(`#area-${widget.area}`);let target;if(widget.area==='kpis')target=area;else{target=$(`#w-${widget.id}`);if(!target){target=h('article',{class:'panel',id:`w-${widget.id}`});area.append(target)}}const data=widget.compute(context.view,context);widget.render(target,data,context)}}
$('#retry').addEventListener('click',boot);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)render()}); window.addEventListener('focus',render);
installSyncBanner();
boot();
