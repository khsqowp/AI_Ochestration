import { MAX_EXPENSE_AMOUNT } from '../calculator.mjs';
import { normalizeMerchant, dupKey, findRule, cleanSourceId } from '../merchant.mjs';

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

export const MAX_CSV_ROWS = 5000;

// rows와 함께 "최대 행 수를 넘어 잘렸는지"를 돌려준다(조용히 자르면 일부만 가져오고도 성공처럼 보인다).
export function parseCsvTextWithMeta(text) {
  const delimiter = (text.split(/\r?\n/).find((line) => line.trim()) ?? '').match(/[,\t;]/g) ?? [];
  const counts = [',', '\t', ';'].map((d) => [d, delimiter.filter((x) => x === d).length]);
  const sep = counts.sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], field = '', quoted = false, truncated = false;
  const push = () => { row.push(field); if (row.some((v) => v !== '')) rows.push(row); row = []; field = ''; return rows.length > MAX_CSV_ROWS; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c; }
    else if (c === '"' && !field) quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\r' || c === '\n') { if (c === '\r' && text[i + 1] === '\n') i++; if (push()) { truncated = true; break; } }
    else field += c;
  }
  if (!truncated && (field || row.length) && push()) truncated = true;
  if (truncated) rows.length = MAX_CSV_ROWS;
  return { rows, truncated };
}
export function parseCsvText(text) { return parseCsvTextWithMeta(text).rows; }

// 서버(src/routes/imports.mjs decodesAsText)와 같은 기준: NUL이 있거나 UTF-8/CP949로 못 읽으면 거부한다.
export function checkImportBuffer(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return '파일이 비어 있습니다.';
  if (bytes.includes(0)) return '텍스트(CSV) 파일이 아닙니다(UTF-16 등은 UTF-8 또는 CP949 CSV로 저장해 주세요).';
  const { encoding } = decodeCsvBufferWithEncoding(bytes);
  return encoding === 'utf-8-lossy' ? '인코딩을 확인할 수 없습니다(UTF-8 또는 CP949만 지원).' : null;
}

const aliases = { date:['date','날짜','이용일자','거래일자','승인일자','거래일','이용일','일자','결제일','이용일시','거래일시','승인일시','일시','결제일시'], time:['time','시간','이용시간'], merchant:['merchant','상호','상호명','가맹점','가맹점명','이용가맹점','이용처','내용','거래내용','적요'], amount:['amount','금액','이용금액','결제금액','승인금액','거래금액','출금금액','출금'], category:['category','카테고리','분류','업종','대분류'], status:['취소여부','상태','승인구분','거래구분','결제상태','승인상태','구분'], sourceId:['고유id','id','uid','uniqueid'] };
export function detectColumns(rows) { for(let r=0;r<Math.min(30,rows.length);r++){const cols={},used=new Set(),cells=rows[r].map(x=>String(x).trim().toLowerCase().replace(/\s/g,''));for(const role of Object.keys(aliases)){let i=cells.findIndex((x,j)=>!used.has(j)&&aliases[role].includes(x));if(i<0&&role!=='sourceId')i=cells.findIndex((x,j)=>!used.has(j)&&aliases[role].some(a=>x.includes(a)));if(i>=0){cols[role]=i;used.add(i);}}if(cols.date!==undefined&&cols.amount!==undefined)return {headerRow:r,columns:{date:cols.date,time:cols.time??null,merchant:cols.merchant??null,amount:cols.amount,category:cols.category??null,status:cols.status??null,sourceId:cols.sourceId??null,statusHeader:cols.status===undefined?'':cells[cols.status]}};}return null;}
export function parseDate(s){s=String(s).normalize('NFKC').trim();let m=s.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일(?:\s*[T ]?(\d{1,2}:\d{2}(?::\d{2})?))?$/);if(m){const [,y,mo,d,t]=m;return validDate(+y,+mo,+d,t);}m=s.match(/^(\d{4}|\d{2})([-./]?)(\d{1,2})\2(\d{1,2})(?:[ T](\d{1,2}:\d{2}(?::\d{2})?))?$/);if(!m)return null;let y=+m[1];if(m[1].length===2)y+=2000;return validDate(y,+m[3],+m[4],m[5]);}
function validDate(y,mo,d,t){const dt=new Date(Date.UTC(y,mo-1,d));if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)return null;return {date:`${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`,time:t?.slice(0,5)??null};}
export function parseAmount(s) {
  // 통화 기호/쉼표/공백을 먼저 지운 뒤 부호를 본다 — `₩(1,234)`와 `(₩1,234)`가 모두 음수여야 한다.
  let v = String(s ?? '').normalize('NFKC').replace(/[−▲]/g, '-').replace(/[₩원,\s]/g, '');
  const neg = /^\(.*\)$/.test(v) || v.includes('-');
  v = v.replace(/[()]/g, '').replace(/^-/, '');
  if (!v || !/^\d+(?:\.\d+)?$/.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(neg ? -n : n) : null;
}

// 시간 열: 13:45 / 13:45:22 / 1345 / 134522 / 오후 1:45 / 1:45 PM -> 'HH:MM'
export function parseTime(s) {
  const t = String(s ?? '').normalize('NFKC').trim();
  let m = t.match(/^(오전|오후|AM|PM)?\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i) ?? t.match(/^()(\d{2})(\d{2})(?:\d{2})?()$/);
  if (!m) return null;
  let hour = Number(m[2]); const minute = Number(m[3]), meridiem = (m[1] || m[4] || '').toLowerCase();
  if (minute > 59 || hour > 23) return null;
  if (meridiem) { if (hour < 1 || hour > 12) return null; hour = hour % 12 + (meridiem === '오후' || meridiem === 'pm' ? 12 : 0); }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

const CANCEL_VALUE = /^(?:y|yes|예|취소|cancel(?:l?ed)?)$/i;
// 구분 열의 '취소'는 "취소 통지 행"(양수 금액)이다: 같은 상호·금액의 원거래와 짝지어 상쇄한다.
function isCancelNotice(columns, row) {
  return columns.statusHeader === '구분' && String(row[columns.status] ?? '').includes('취소');
}
function isCancelled(columns, row) {
  if (columns.status === null || columns.statusHeader === '구분') return false;
  const text = String(row[columns.status] ?? '').trim();
  if (columns.statusHeader === '취소여부' && CANCEL_VALUE.test(text)) return true;
  return (text.includes('취소') && !text.includes('미취소')) || (/cancel/i.test(text) && !/(?:not|un)[\s-]?cancel/i.test(text));
}

function parseRow(row, found, index) {
  const { columns } = found;
  const date = parseDate(row[columns.date] ?? '');
  const merchantRaw = columns.merchant === null ? '' : row[columns.merchant] ?? '';
  return {
    index, line: found.headerRow + index + 2, date, amount: parseAmount(row[columns.amount] ?? ''),
    merchant: normalizeMerchant(merchantRaw),
    display: String(merchantRaw).replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80),
    time: (columns.time === null ? null : parseTime(row[columns.time])) ?? date?.time ?? null,
    cancelled: isCancelled(columns, row), cancelNotice: columns.status !== null && isCancelNotice(columns, row),
    sourceId: columns.sourceId === null ? null : cleanSourceId(String(row[columns.sourceId] ?? '')), categoryText: String(columns.category === null ? '' : row[columns.category] ?? '').trim().toLowerCase(),
  };
}

// 음수(취소/환불) 행을 파일 "전체"에서 짝이 되는 원거래와 맺는다(최신순 파일에서는 취소가 원거래보다 앞에 온다).
// 같은 상호·같은 절대금액이며, 취소 날짜 이전(같은 날 포함) 중 가장 가까운 것을 우선하고 없으면 이후 중 가장 이른 것.
function pairCancellations(parsed) {
  const pairs = new Map(), taken = new Set();
  for (const neg of parsed) {
    if (neg.cancelled || !neg.date || neg.amount === null || !(neg.cancelNotice ? neg.amount > 0 : neg.amount < 0)) continue;
    const target = neg.cancelNotice ? neg.amount : -neg.amount;
    const pool = parsed.filter((p) => !taken.has(p.index) && !p.cancelled && !p.cancelNotice && p.date && p.amount === target && p.merchant === neg.merchant);
    const before = pool.filter((p) => p.date.date <= neg.date.date).sort((a, b) => b.date.date.localeCompare(a.date.date) || b.index - a.index);
    const after = pool.filter((p) => p.date.date > neg.date.date).sort((a, b) => a.date.date.localeCompare(b.date.date) || a.index - b.index);
    const original = before[0] ?? after[0];
    if (!original) continue;
    taken.add(original.index);
    pairs.set(neg.index, 'cancel'); pairs.set(original.index, 'original');
  }
  return pairs;
}

// 파일 안에 원거래가 없는 취소 통지: 기존 내역 중 같은 상호·금액이고 날짜가 취소일 이하인 것 중 가장 가까운 지출.
function findExistingOriginal(p, existing, claimed) {
  return existing.filter((x) => x.type === 'expense' && !claimed.has(x.id) && x.amount === p.amount && x.date <= p.date.date && normalizeMerchant(x.note) === p.merchant)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
}

const TRUNCATED_MESSAGE = `파일이 ${MAX_CSV_ROWS.toLocaleString('ko-KR')}행을 넘어 일부만 읽혔습니다. 가져오지 않았습니다 — 파일을 나눠서 올려 주세요.`;

export function buildImportPreview({ rows, truncated = false, existing = [], categories = [], rules = [], makeId = () => crypto.randomUUID() }) {
  const found = detectColumns(rows);
  const empty = { rows: [], counts: { ok: 0, duplicate: 0, invalid: 0, cancelExisting: 0 } };
  if (!found) return { columns: null, ...empty, error: '헤더를 찾지 못했습니다' };
  const parsed = rows.slice(found.headerRow + 1).map((row, i) => parseRow(row, found, i));
  const pairs = pairCancellations(parsed);
  const keyOf = (x) => (x.sourceId ? `id:${x.sourceId}` : dupKey(x));
  const claimed = new Set();
  const existingKeys = new Set(existing.filter((x) => x.type === 'expense').map(keyOf)), seen = new Set(existingKeys), out = [];
  let accepted = 0;
  for (const p of parsed) {
    let status = 'invalid', reason = '', tx, categorySource, cancelTargetId;
    if (p.cancelled) reason = '승인취소 건 제외';
    else if (pairs.get(p.index) === 'original') reason = '승인취소로 상쇄';
    else if (pairs.get(p.index) === 'cancel') reason = '승인취소(원거래 상쇄)';
    else if (!p.date) reason = '날짜 형식 오류';
    else if (p.amount === null) reason = '금액 형식 오류';
    else if (p.cancelNotice && p.amount > 0) {
      const target = findExistingOriginal(p, existing, claimed);
      if (!target) reason = '원거래 없는 취소';
      else { claimed.add(target.id); status = 'cancel-existing'; cancelTargetId = target.id; reason = `기존 내역 삭제: ${target.date} ${target.note ?? ''} ${target.amount.toLocaleString('ko-KR')}원`; }
    }
    else if (p.amount < 0) reason = '환불/취소(음수) 건 제외';
    else if (p.amount === 0) reason = '금액 0 제외';
    else if (p.amount > MAX_EXPENSE_AMOUNT) reason = '금액 형식 오류';
    else {
      const key = keyOf({ date: p.date.date, note: p.merchant, amount: p.amount, sourceId: p.sourceId });
      if (seen.has(key)) { status = 'duplicate'; reason = existingKeys.has(key) ? '중복(기존 내역)' : '중복(파일 내)'; }
      else if (existing.length + accepted >= 10000) reason = '저장 한도 초과';
      else {
        const rule = findRule(rules, p.merchant), cat = categories.find((c) => c.kind === 'expense' && c.name?.trim().toLowerCase() === p.categoryText);
        categorySource = rule ? 'rule' : cat ? 'csv' : 'default';
        tx = { id: makeId(), date: p.date.date, type: 'expense', amount: p.amount, categoryId: rule ?? cat?.id ?? 'other-expense', note: p.display };
        if (p.time) tx.time = p.time;
        if (p.sourceId) tx.sourceId = p.sourceId;
        status = 'ok'; reason = ''; seen.add(key); accepted++;
      }
    }
    out.push({ line: p.line, status, reason, ...(cancelTargetId ? { cancelTargetId } : {}), ...(tx ? { tx, categorySource } : {}) });
  }
  const count = (s) => out.filter((x) => x.status === s).length;
  return { columns: found, rows: out, counts: { ok: count('ok'), duplicate: count('duplicate'), invalid: count('invalid'), cancelExisting: count('cancel-existing') }, ...(truncated ? { error: TRUNCATED_MESSAGE } : {}) };
}
export function commitImport(state,preview){const gone=new Set(preview.rows.filter(x=>x.status==='cancel-existing').map(x=>x.cancelTargetId));return [...state.transactions.filter(t=>!gone.has(t.id)),...preview.rows.filter(x=>x.status==='ok').map(x=>x.tx)];}
