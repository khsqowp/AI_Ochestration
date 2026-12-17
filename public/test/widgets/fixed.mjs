import { h, svg, clear } from '../lib/dom.mjs';
import { formatWon } from '../data.mjs';
const money = n => formatWon(Number(n) || 0);
export default {id:'fixed',title:'월 고정액 항목',area:'row-a',compute:v=>({items:v.fixedItems,total:v.fixedTotal}),render(el,d){clear(el);el.append(h('h2',{},this.title,h('span',{class:'badge'},`총 ${money(d.total)}`)));d.items.forEach(x=>el.append(h('div',{class:'simple-item'},h('span',{class:'rowname'},'▣ ',x.name),h('b',{},money(x.amount)))));}};
