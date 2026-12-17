import { h, svg, clear } from '../lib/dom.mjs';
import { formatWon } from '../data.mjs';
const money = n => formatWon(Number(n) || 0);
const colors=['#7664d8','#4f8edb','#63b3d4','#67b88b','#e4b655','#e4828b','#9c6add'];
export default {id:'allocation',title:'투자 분배 비율/금액',area:'row-a',compute:v=>({rows:v.allocation,custom:v.allocationCustom}),render(el,d,ctx){clear(el);el.append(h('div',{class:'panel-head'},h('h2',{},this.title,h('span',{class:'badge'},d.custom?'사용자 설정':'월급 계획 기준')),h('button',{type:'button','aria-label':'투자 분배 설정',disabled:ctx.sample,onclick:()=>ctx.openers.allocation()},'설정 연동')));d.rows.forEach((a,i)=>el.append(h('div',{class:`item${a.muted?' muted':''}`},h('span',{},a.name),h('span',{},`${a.percent}%`),h('span',{class:'bar'},h('i',{style:{width:`${a.percent*2}%`,background:colors[i%7]}})),h('b',{},money(a.amount)))));}};
