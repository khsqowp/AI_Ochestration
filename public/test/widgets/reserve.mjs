import { h, svg, clear } from '../lib/dom.mjs';
import { formatWon } from '../data.mjs';
const money = n => formatWon(Number(n) || 0);
export default {id:'reserve',title:'연회비 대비 준비금',area:'row-a',compute:v=>({items:v.reserveItems,annual:v.reserveAnnualTotal,monthly:v.reserveMonthly}),render(el,d){clear(el);el.append(h('h2',{},this.title,h('span',{class:'badge'},`연 ${money(d.annual)} · 월 ${money(d.monthly)}`)));d.items.forEach(x=>el.append(h('div',{class:'simple-item'},h('span',{class:'rowname'},'▣ ',x.name),h('b',{},money(x.amount)))));}};
