import { MAX_EXPENSE_AMOUNT } from '../calculator.mjs';

export function decodeCsvBuffer(buffer) {
  for (const encoding of ['utf-8', 'euc-kr', 'windows-949']) {
    try { return new TextDecoder(encoding, { fatal: true }).decode(buffer).replace(/^\uFEFF/, ''); }
    catch { /* try the next encoding */ }
  }
  return new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, '');
}

export function parseCsvText(text) {
  const delimiter = (text.split(/\r?\n/).find((line) => line.trim()) ?? '').match(/[,\t;]/g) ?? [];
  const counts = [',', '\t', ';'].map((d) => [d, delimiter.filter((x) => x === d).length]);
  const sep = counts.sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c; }
    else if (c === '"' && !field) quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\r' || c === '\n') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); if (row.some((v) => v !== '')) rows.push(row); row = []; field = ''; if (rows.length >= 5000) break; }
    else field += c;
  }
  if (rows.length < 5000 && (field || row.length)) { row.push(field); if (row.some((v) => v !== '')) rows.push(row); }
  return rows;
}

const aliases = {
 date: ['date','날짜','이용일자','거래일자','승인일자','거래일','이용일','일자','결제일','이용일시','거래일시','승인일시'], time:['time','시간','이용시간'],
 merchant:['merchant','상호','상호명','가맹점','가맹점명','이용가맹점','이용처','내용','거래내용','적요'], amount:['amount','금액','이용금액','결제금액','승인금액','거래금액','출금금액','출금'], category:['category','카테고리','분류','업종','대분류']
};
export function detectColumns(rows) {
 for (let r=0;r<Math.min(10,rows.length);r++) { const cols={}; const used=new Set();
  for (const role of Object.keys(aliases)) { const cells=rows[r].map(x=>String(x).trim().toLowerCase().replace(/\s/g,'')); let i=cells.findIndex((x,j)=>!used.has(j)&&aliases[role].includes(x)); if(i<0)i=cells.findIndex((x,j)=>!used.has(j)&&aliases[role].some(a=>x.includes(a))); if(i>=0){cols[role]=i;used.add(i);} }
  if(cols.date!==undefined&&cols.amount!==undefined)return {headerRow:r,columns:{date:cols.date,time:cols.time??null,merchant:cols.merchant??null,amount:cols.amount,category:cols.category??null}};
 } return null;
}
export function parseDate(s) { const m=String(s).trim().match(/^(\d{4}|\d{2})([-./]?)(\d{1,2})\2(\d{1,2})(?:[ T](\d{1,2}:\d{2}(?::\d{2})?))?$/); if(!m)return null; let y=+m[1]; if(m[1].length===2)y+=2000; const mo=+m[3],d=+m[4],dt=new Date(Date.UTC(y,mo-1,d)); if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return null; return {date:`${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`,time:m[5]?.slice(0,5)??null}; }
export function parseAmount(s) { let v=String(s).replace(/[원₩,\s]/g,'').trim(), neg=/^\(.*\)$/.test(v)||v.startsWith('-'); v=v.replace(/[()]/g,'').replace(/^-/, ''); if(!v||!/^\d+(?:\.\d+)?$/.test(v))return null; const n=Number(v); return Number.isFinite(n)?Math.round(neg?-n:n):null; }
export function buildImportPreview({rows,existing=[],categories=[],makeId=()=>crypto.randomUUID()}) {
 const found=detectColumns(rows); if(!found)return {columns:null,rows:[],counts:{ok:0,duplicate:0,invalid:0},error:'헤더를 찾지 못했습니다'};
 const seen=new Set(existing.filter(x=>x.type==='expense').map(x=>`${x.date}|${String(x.note??'').trim().toLowerCase().replace(/\s+/g,' ')}|${x.amount}`)); const out=[]; let accepted=0;
 rows.slice(found.headerRow+1).forEach((r,i)=>{const line=found.headerRow+i+2, date=parseDate(r[found.columns.date]??''),amount=parseAmount(r[found.columns.amount]??''),merchant=String(r[found.columns.merchant]===null||found.columns.merchant===null?'':r[found.columns.merchant]??'').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,80).trim(); let status='invalid',reason='',tx;
 if(!date)reason='날짜 형식 오류'; else if(amount===null)reason='금액 형식 오류'; else if(amount<0)reason='환불/취소(음수) 건 제외'; else if(amount===0)reason='금액 0 제외'; else if(amount>MAX_EXPENSE_AMOUNT)reason='금액 형식 오류';
 else {const key=`${date.date}|${merchant.toLowerCase().replace(/\s+/g,' ')}|${amount}`; if(seen.has(key)){status='duplicate';reason=existing.some(x=>x.type==='expense'&&`${x.date}|${String(x.note??'').trim().toLowerCase().replace(/\s+/g,' ')}|${x.amount}`===key)?'중복(기존 내역)':'중복(파일 내)';}
 else if(existing.length+accepted>=10000)reason='저장 한도 초과'; else {const cat=categories.find(c=>c.kind==='expense'&&c.name?.trim().toLowerCase()===String(r[found.columns.category]??'').trim().toLowerCase());tx={id:makeId(),date:date.date,type:'expense',amount,categoryId:cat?.id??'other-expense',note:merchant};if(date.time)tx.time=date.time;status='ok';reason='';seen.add(key);accepted++;}}
 out.push({line,status,reason,...(tx?{tx}:{})});});
 return {columns:found,rows:out,counts:{ok:out.filter(x=>x.status==='ok').length,duplicate:out.filter(x=>x.status==='duplicate').length,invalid:out.filter(x=>x.status==='invalid').length}};
}
export function commitImport(state,preview){return [...state.transactions,...preview.rows.filter(x=>x.status==='ok').map(x=>x.tx)];}
