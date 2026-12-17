import { allocateSalary, normalizeSalaryToStep, summarizeExpenses, summarizeLedger, transactionShare } from '../calculator.mjs';
import { defaultAllocation, validateAllocation, computeAllocation } from './allocation.mjs';
import { formatWon, sampleKpis, sampleMonthly, sampleRecent, categories as sampleCategories, fixedItems as sampleFixed, reserveItems as sampleReserve, allocations as sampleAllocations } from './data.mjs';

export function kstDateKey(now = new Date()) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value])); return `${p.year}-${p.month}-${p.day}`; }
export function kstMonthKey(now = new Date()) { return kstDateKey(now).slice(0,7); }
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
 const total=expense.filter(t=>t.date.slice(0,7)===month).reduce((s,t)=>s+transactionShare(t),0);
 const sum=pred=>expense.filter(pred).reduce((s,t)=>s+transactionShare(t),0);
 const ledger=summarizeLedger(txs,cats,month);
 const grouped=new Map(); for(const t of expense.filter(t=>t.date.slice(0,7)===month)){const name=cats.find(c=>c.id===t.categoryId)?.name||'그 외'; grouped.set(name,(grouped.get(name)||0)+transactionShare(t));}
 let rows=[...grouped].map(([name,amount])=>({name,amount})).sort((a,b)=>b.amount-a.amount); if(rows.length>6){const rest=rows.slice(6).reduce((s,x)=>s+x.amount,0);rows=rows.slice(0,6);rows.push({name:'그 외',amount:rest});}
 let rounded=0; const categoryRows=rows.map((r,i)=>{const percent=i===rows.length-1?Math.round((100-rounded)*10)/10:(total?Math.round(r.amount/total*1000)/10:0);rounded+=percent;return {...r,percent};});
 const year=month.slice(0,4), recent=expense.map((t,i)=>({...t,i})).filter(t=>t.date.slice(0,7)===month).sort((a,b)=>b.date.localeCompare(a.date)||(b.time||'').localeCompare(a.time||'')||a.i-b.i).slice(0,10).map(t=>({id:t.id,date:t.date,time:t.time,merchant:t.note||'(상호 없음)',amount:t.amount,share:transactionShare(t),categoryName:cats.find(c=>c.id===t.categoryId)?.name||'그 외',dutch:dutchLabel(t)}));
 return {isEmpty:allEmpty,kpis:[{label:'월급',value:salary},{label:'월 고정액',value:summary.monthlyTotal},{label:'연회비 대비용 준비 금액',value:summary.annualMonthlyReserve},{label:'현재 지출',value:ledger.expenses},{label:'금일 지출',value:sum(t=>t.date===todayKey)},{label:'금주 지출',value:sum(t=>t.date>=week.start&&t.date<=week.end)}],allocation,allocationCustom,unallocated:computed.unallocated,fixedItems:(state.monthlyExpenses||[]).map(({name,amount})=>({name,amount})),fixedTotal:summary.monthlyTotal,reserveItems:(state.annualExpenses||[]).map(({name,amount})=>({name,amount})),reserveAnnualTotal:summary.annualTotal,reserveMonthly:summary.annualMonthlyReserve,categories:categoryRows,total,monthly:Array.from({length:12},(_,i)=>({month:i+1,amount:sum(t=>t.date.startsWith(`${year}-${String(i+1).padStart(2,'0')}-`))})),recent};
}
export function sampleView() { const monthly=sampleKpis[0][1]; return {isEmpty:false,kpis:sampleKpis.map(([label,value])=>({label,value})),allocation:sampleAllocations.map((a,i)=>({id:String(i),...a})),allocationCustom:false,unallocated:0,fixedItems:sampleFixed,fixedTotal:1120000,reserveItems:sampleReserve,reserveAnnualTotal:252000,reserveMonthly:21000,categories:sampleCategories,total:1845000,monthly:sampleMonthly.map((amount,i)=>({month:i+1,amount})),recent:sampleRecent.map(([when,merchant,amount,category,dutch],i)=>{const day=String(15-Math.floor(i/2)).padStart(2,'0');return {id:String(i),date:`2026-12-${day}`,time:when.match(/\d{2}:\d{2}/)?.[0],merchant,amount,share:amount,categoryName:category,dutch:dutch==='-'?null:dutch};})}; }
