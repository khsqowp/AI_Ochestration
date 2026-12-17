import { h, svg, clear } from '../lib/dom.mjs';
import { formatWon } from '../data.mjs';
const money = n => formatWon(Number(n) || 0);
export default { id:'kpis', title:'요약', area:'kpis', compute: state => state.kpis, render(el,data){ clear(el); data.forEach(k=>el.append(h('div',{class:'kpi'},h('span',{},k.label),h('strong',{},money(k.value))))); } };
