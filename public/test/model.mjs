import { allocateSalary, normalizeSalaryToStep, summarizeExpenses, summarizeLedger, transactionShare } from '../calculator.mjs';
import { defaultAllocation, validateAllocation, computeAllocation } from './allocation.mjs';
import { formatWon, sampleKpis, sampleMonthly, sampleRecent, categories as sampleCategories, fixedItems as sampleFixed, reserveItems as sampleReserve, allocations as sampleAllocations } from './data.mjs';

export function kstDateKey(now = new Date()) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value])); return `${p.year}-${p.month}-${p.day}`; }
export function kstMonthKey(now = new Date()) { return kstDateKey(now).slice(0,7); }
export function monthShift(key, delta) { const [y,m]=key.split('-').map(Number), d=new Date(Date.UTC(y,m-1+delta,1)); return d.toISOString().slice(0,7); }
// 연도 드롭다운: 오늘 기준 ±3년 + 데이터에 있는 모든 연도 + 지금 선택한 연도(선택값이 목록에서 사라지지 않게).
export function yearOptions(state, todayKey, selectedMonth) {
  const years = new Set(), current = Number(todayKey.slice(0, 4));
  for (let i = -3; i <= 3; i++) years.add(current + i);
  for (const tx of state?.transactions ?? []) { const y = Number(String(tx.date).slice(0, 4)); if (Number.isInteger(y)) years.add(y); }
  if (selectedMonth) years.add(Number(selectedMonth.slice(0, 4)));
  return [...years].filter((y) => Number.isInteger(y)).sort((a, b) => a - b);
}
export function weekRange(key) { const d=new Date(`${key}T00:00:00Z`), day=(d.getUTCDay()+6)%7; d.setUTCDate(d.getUTCDate()-day); const start=d.toISOString().slice(0,10); d.setUTCDate(d.getUTCDate()+6); return {start,end:d.toISOString().slice(0,10)}; }
export function dutchLabel(tx) { return tx.splitCount ? `1/${tx.splitCount} (${formatWon(transactionShare(tx))})` : null; }
export function formatWhen(date,time) { const d=new Date(`${date}T00:00:00Z`); return `${date.replaceAll('-','.')} (${['일','월','화','수','목','금','토'][d.getUTCDay()]})${time ? ` ${time}` : ''}`; }
export function weekdayLabel(date) { return formatWhen(date); }
export function niceAxis(v) { if (!(v>0)) return {max:1_000_000,ticks:[0,250000,500000,750000,1000000]}; const raw=v/4,p=10**Math.floor(Math.log10(raw)),n=raw/p,step=(n<=1?1:n<=2?2:n<=5?5:10)*p,max=Math.ceil(v/step)*step; return {max,ticks:Array.from({length:5},(_,i)=>i*max/4)}; }
export function buildDashboard(state, month, todayKey) {
 const txs=state.transactions||[], cats=state.categories||[], expense=txs.filter(t=>t.type==='expense'), allEmpty=!expense.length;
 const salary=normalizeSalaryToStep(state.salary), salaryBuckets=allocateSalary(salary), summary=summarizeExpenses(salaryBuckets,state), week=weekRange(todayKey);
 const allocationCustom=validateAllocation(state.dashboardAllocation).ok;
 const computed=allocationCustom?computeAllocation(salary,state.dashboardAllocation):{rows:defaultAllocation(salary),unallocated:0};
 const allocation=computed.rows.map(({id,name,percent,amount})=>({id,name,percent,amount}));
 if(computed.unallocated>0) allocation.push({id:'unallocated',name:'미배정',percent:salary?Math.round(computed.unallocated/salary*1000)/10:0,amount:computed.unallocated,muted:true});
 const selected=expense.filter(t=>t.date.slice(0,7)===month);
 const total=selected.reduce((s,t)=>s+transactionShare(t),0);
 const sum=pred=>expense.filter(pred).reduce((s,t)=>s+transactionShare(t),0);
 const ledger=summarizeLedger(txs,cats,month);
 const grouped=new Map(); for(const t of selected){const name=cats.find(c=>c.id===t.categoryId)?.name||'기타 지출'; grouped.set(name,(grouped.get(name)||0)+transactionShare(t));}
 let rows=[...grouped].map(([name,amount])=>({name,amount})).filter(r=>r.amount>0).sort((a,b)=>b.amount-a.amount); if(rows.length>7){const rest=rows.slice(6).reduce((s,x)=>s+x.amount,0);rows=rows.slice(0,6);rows.push({name:'기타',amount:rest});}
 const tenths=rows.map(r=>total? r.amount/total*1000:0), floors=tenths.map(Math.floor), remainder=1000-floors.reduce((a,b)=>a+b,0); tenths.map((v,i)=>[v-Math.floor(v),i]).sort((a,b)=>b[0]-a[0]).slice(0,remainder).forEach(([,i])=>floors[i]++); const categoryRows=rows.map((r,i)=>({...r,percent:floors[i]/10}));
 const year=month.slice(0,4), current=kstMonthKey(new Date(`${todayKey}T00:00:00Z`)), recent=expense.map((t,i)=>({...t,i})).filter(t=>t.date.slice(0,7)===month).sort((a,b)=>b.date.localeCompare(a.date)||(b.time?1:0)-(a.time?1:0)||(b.time||'').localeCompare(a.time||'')||b.i-a.i).slice(0,10).map(t=>({id:t.id,date:t.date,time:t.time,merchant:t.note||'(상호 없음)',amount:t.amount,share:transactionShare(t),categoryName:cats.find(c=>c.id===t.categoryId)?.name||'기타 지출',dutch:dutchLabel(t)}));
 return {isEmpty:allEmpty,kpis:[{label:'월급',value:salary},{label:'월 고정액',value:summary.monthlyTotal},{label:'연회비 대비용 준비 금액',value:summary.annualMonthlyReserve},{label:'현재 지출',value:total},{label:'금일 지출',value:sum(t=>t.date===todayKey)},{label:'금주 지출',value:sum(t=>t.date>=week.start&&t.date<=week.end)}],allocation,allocationCustom,unallocated:computed.unallocated,fixedItems:(state.monthlyExpenses||[]).map(({name,amount})=>({name,amount})),fixedTotal:summary.monthlyTotal,reserveItems:(state.annualExpenses||[]).map(({name,amount})=>({name,amount})),reserveAnnualTotal:summary.annualTotal,reserveMonthly:summary.annualMonthlyReserve,categories:categoryRows,total,monthly:Array.from({length:12},(_,i)=>{const key=`${year}-${String(i+1).padStart(2,'0')}`,future=key>current; return {month:i+1,amount:future?0:sum(t=>t.date.startsWith(`${key}-`)),future};}),recent};
}
export function sampleView() { const monthly=sampleKpis[0][1]; return {isEmpty:false,kpis:sampleKpis.map(([label,value])=>({label,value})),allocation:sampleAllocations.map((a,i)=>({id:String(i),...a})),allocationCustom:false,unallocated:0,fixedItems:sampleFixed,fixedTotal:1120000,reserveItems:sampleReserve,reserveAnnualTotal:252000,reserveMonthly:21000,categories:sampleCategories,total:1845000,monthly:sampleMonthly.map((amount,i)=>({month:i+1,amount})),recent:sampleRecent.map(([when,merchant,amount,category,dutch],i)=>{const day=String(15-Math.floor(i/2)).padStart(2,'0');return {id:String(i),date:`2026-12-${day}`,time:when.match(/\d{2}:\d{2}/)?.[0],merchant,amount,share:amount,categoryName:category,dutch:dutch==='-'?null:dutch};})}; }
