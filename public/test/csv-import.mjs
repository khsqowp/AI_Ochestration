import { MAX_EXPENSE_AMOUNT } from '../calculator.mjs';
import { normalizeMerchant, dupKey, findRule } from '../merchant.mjs';

export function decodeCsvBuffer(buffer) {
  return decodeCsvBufferWithEncoding(buffer).text;
}

export function decodeCsvBufferWithEncoding(buffer) {
  for (const encoding of ['utf-8', 'euc-kr', 'windows-949']) {
    try { return { text: new TextDecoder(encoding, { fatal: true }).decode(buffer).replace(/^\uFEFF/, ''), encoding }; }
    catch { /* try the next encoding */ }
  }
  return { text: new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, ''), encoding: 'utf-8-lossy' };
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

const aliases = { date:['date','날짜','이용일자','거래일자','승인일자','거래일','이용일','일자','결제일','이용일시','거래일시','승인일시'], time:['time','시간','이용시간'], merchant:['merchant','상호','상호명','가맹점','가맹점명','이용가맹점','이용처','내용','거래내용','적요'], amount:['amount','금액','이용금액','결제금액','승인금액','거래금액','출금금액','출금'], category:['category','카테고리','분류','업종','대분류'], status:['취소여부','상태','승인구분','거래구분','결제상태','승인상태'] };
export function detectColumns(rows) { for(let r=0;r<Math.min(30,rows.length);r++){const cols={},used=new Set(),cells=rows[r].map(x=>String(x).trim().toLowerCase().replace(/\s/g,''));for(const role of Object.keys(aliases)){let i=cells.findIndex((x,j)=>!used.has(j)&&aliases[role].includes(x));if(i<0)i=cells.findIndex((x,j)=>!used.has(j)&&aliases[role].some(a=>x.includes(a)));if(i>=0){cols[role]=i;used.add(i);}}if(cols.date!==undefined&&cols.amount!==undefined)return {headerRow:r,columns:{date:cols.date,time:cols.time??null,merchant:cols.merchant??null,amount:cols.amount,category:cols.category??null,status:cols.status??null,statusHeader:cols.status===undefined?'':cells[cols.status]}};}return null;}
export function parseDate(s){s=String(s).normalize('NFKC').trim();let m=s.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일(?:\s*[T ]?(\d{1,2}:\d{2}(?::\d{2})?))?$/);if(m){const [,y,mo,d,t]=m;return validDate(+y,+mo,+d,t);}m=s.match(/^(\d{4}|\d{2})([-./]?)(\d{1,2})\2(\d{1,2})(?:[ T](\d{1,2}:\d{2}(?::\d{2})?))?$/);if(!m)return null;let y=+m[1];if(m[1].length===2)y+=2000;return validDate(y,+m[3],+m[4],m[5]);}
function validDate(y,mo,d,t){const dt=new Date(Date.UTC(y,mo-1,d));if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return null;return {date:`${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`,time:t?.slice(0,5)??null};}
export function parseAmount(s){let v=String(s??'').normalize('NFKC').replace(/[−▲]/g,'-').trim(),neg=/^\(.*\)$/.test(v)||v.includes('-');v=v.replace(/[()]/g,'').replace(/[₩원,\s]/g,'').replace(/^-/, '');if(!v||!/^(?:\d+)(?:\.\d+)?$/.test(v))return null;const n=Number(v);return Number.isFinite(n)?Math.round(neg?-n:n):null;}
export function buildImportPreview({rows,existing=[],categories=[],rules=[],makeId=()=>crypto.randomUUID()}){const found=detectColumns(rows);if(!found)return {columns:null,rows:[],counts:{ok:0,duplicate:0,invalid:0},error:'헤더를 찾지 못했습니다'};const existingKeys=new Set(existing.filter(x=>x.type==='expense').map(dupKey)),seen=new Set(existingKeys),out=[];let accepted=0;rows.slice(found.headerRow+1).forEach((r,i)=>{const line=found.headerRow+i+2,date=parseDate(r[found.columns.date]??''),amount=parseAmount(r[found.columns.amount]??''),merchant=normalizeMerchant(r[found.columns.merchant]??''),display=String(r[found.columns.merchant]??'').replace(/[\x00-\x1f\x7f]/g,' ').replace(/\s+/g,' ').trim().slice(0,80);let status='invalid',reason='',tx,categorySource;const st=String(r[found.columns.status]??'').trim(),cancel=found.columns.status!==null&&((st.includes('취소')&&!st.includes('미취소'))||(found.statusHeader==='취소여부'&&/^(Y|예|취소)$/i.test(st)));if(cancel)reason='승인취소 건 제외';else if(!date)reason='날짜 형식 오류';else if(amount===null)reason='금액 형식 오류';else if(amount<0){const prior=[...out].reverse().find(x=>x.status==='ok'&&normalizeMerchant(x.tx.note)===merchant&&Math.abs(x.tx.amount)===Math.abs(amount));if(prior){prior.status='invalid';prior.reason='승인취소로 상쇄';seen.delete(dupKey(prior.tx));accepted--;}reason=prior?'승인취소(원거래 상쇄)':'환불/취소(음수) 건 제외';}else if(amount===0)reason='금액 0 제외';else if(amount>MAX_EXPENSE_AMOUNT)reason='금액 형식 오류';else{const key=dupKey({date:date.date,note:merchant,amount});if(seen.has(key)){status='duplicate';reason=[...existingKeys].some(k=>k===key)?'중복(기존 내역)':'중복(파일 내)';}else if(existing.length+accepted>=10000)reason='저장 한도 초과';else{const rule=findRule(rules,merchant),cat=categories.find(c=>c.kind==='expense'&&c.name?.trim().toLowerCase()===String(r[found.columns.category]??'').trim().toLowerCase());categorySource=rule?'rule':cat?'csv':'default';tx={id:makeId(),date:date.date,type:'expense',amount,categoryId:rule??cat?.id??'other-expense',note:display};if(date.time)tx.time=date.time;status='ok';reason='';seen.add(key);accepted++;}}out.push({line,status,reason,...(tx?{tx,categorySource}:{})});});return {columns:found,rows:out,counts:{ok:out.filter(x=>x.status==='ok').length,duplicate:out.filter(x=>x.status==='duplicate').length,invalid:out.filter(x=>x.status==='invalid').length}};}
export function commitImport(state,preview){return [...state.transactions,...preview.rows.filter(x=>x.status==='ok').map(x=>x.tx)];}
