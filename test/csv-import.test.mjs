import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeCsvBuffer, parseCsvText, parseAmount, parseDate, buildImportPreview, commitImport } from '../public/test/csv-import.mjs';

const hex = 'b3afc2a52cbbf3c8a32cb1ddbed70a323032362d31322d31352cbdbac5b8b9f7bdba2c353830300a';
test('CSV quoting, escaped quotes, embedded newlines and CRLF', () => {
  assert.deepEqual(parseCsvText('date,merchant,amount\r\n2026-12-15,"Cafe, ""Best""\nshop",5800\r\n'), [['date','merchant','amount'], ['2026-12-15','Cafe, "Best"\nshop','5800']]);
});
test('tab and semicolon delimiters', () => {
  assert.deepEqual(parseCsvText('date\tmerchant\tamount\n2026-12-15\tCafe\t5800'), [['date','merchant','amount'],['2026-12-15','Cafe','5800']]);
  assert.deepEqual(parseCsvText('date;merchant;amount\n2026-12-15;Cafe;5800'), [['date','merchant','amount'],['2026-12-15','Cafe','5800']]);
});
test('decodes EUC-KR bytes and strips UTF-8 BOM', () => {
  assert.equal(decodeCsvBuffer(new Uint8Array(Buffer.from(hex,'hex'))), '날짜,상호,금액\n2026-12-15,스타벅스,5800\n');
  assert.equal(decodeCsvBuffer(new TextEncoder().encode('\uFEFFdate,merchant,amount')), 'date,merchant,amount');
});
test('amount formats', () => {
  for (const [input, expected] of [['1,234',1234],['₩1,234',1234],['1234원',1234],['(1,234)',-1234],['-1,234',-1234],['₩-1,234',-1234],['1,234.00',1234],['１２，３４５₩',12345],['−500',-500],['▲500',-500],['12,000원',12000],['₩5,800',5800],['0',0]]) assert.equal(parseAmount(input),expected);
  for (const input of ['', 'garbage', '1,2,3x']) assert.equal(parseAmount(input),null);
});
test('date formats and impossible dates',()=>{for(const s of ['2026년 12월 15일','2026년12월15일','2026년 12월 15일 13:45','2026년12월15일 13:45:22','26.12.15','26-12-15','20261215','2026-12-15 13:45'])assert.ok(parseDate(s),s);for(const s of ['2026-02-30','2026년 2월 30일'])assert.equal(parseDate(s),null);});
test('header variants, duplicates, categories, validation and immutable commit', () => {
  const cases = [
    [['date','merchant','amount'], ['2026-12-15','A','1,000']],
    [['이용일자','가맹점명','이용금액'], ['2026-12-15','A','1,000']],
    [['날짜','상호','금액','분류'], ['2026-12-15','A','1,000','식비']],
  ];
  cases.forEach(([head,row],i) => { const p=buildImportPreview({rows:i===2?[['preamble'],['report'],head,row]:[head,row],makeId:()=>`id${i}`}); assert.equal(p.counts.ok,1); });
  const rows=[['날짜','상호','금액','분류'],['2026-12-15','스타벅스','5,800','식비'],['2026-12-15','스타벅스','5800','식비'],['2026-12-16','환불','-500','미분류'],['2026-02-30','날짜오류','300','미분류'],['2026-12-16','제로','0','미분류'],['2026-12-17','괄호','(1,000)','미분류'],['2026-12-18','새가맹점','12,000원','알수없음']];
  const original=[{id:'old',type:'income'}]; const p=buildImportPreview({rows,existing:[{type:'expense',date:'2026-12-15',note:'스타벅스',amount:5800}],categories:[{id:'food',kind:'expense',name:'식비'}],makeId:(()=>{let n=0;return()=>`new${++n}`})()});
  assert.deepEqual(p.rows.map(x=>x.status),['duplicate','duplicate','invalid','invalid','invalid','invalid','ok']);
  assert.equal(p.rows[0].reason,'중복(기존 내역)'); assert.equal(p.rows[1].reason,'중복(기존 내역)');
  assert.equal(p.rows[0].line,2); assert.equal(p.rows[1].reason,'중복(기존 내역)');
  const categorized=buildImportPreview({rows:[['날짜','상호','금액','분류'],['2026-12-15','Cafe','100','식비']],categories:[{id:'food',kind:'expense',name:'식비'}],makeId:()=>`cat`}); assert.equal(categorized.rows[0].tx.categoryId,'food');
  const base={transactions:original}; const result=commitImport(base,p); assert.deepEqual(base.transactions,original); assert.equal(result.length,2); assert.equal(result[1].categoryId,'other-expense');
});
test('within-file duplicate and 10000 transaction capacity', () => {
  const rows=[['date','merchant','amount'],['2026-12-15','A','100'],['2026-12-15','A','100']];
  const p=buildImportPreview({rows,makeId:()=> 'x'}); assert.equal(p.rows[1].status,'duplicate'); assert.equal(p.rows[1].reason,'중복(파일 내)');
  const big=[['date','merchant','amount'], ...Array.from({length:2},(_,i)=>[`2026-12-15`,`M${i}`,100])];
  const full=buildImportPreview({rows:big,existing:Array.from({length:9999},(_,i)=>({type:'income',id:i})),makeId:()=> 'x'}); assert.deepEqual(full.rows.map(x=>x.status),['ok','invalid']); assert.equal(full.rows[1].reason,'저장 한도 초과');
});
test('30-row preamble, BOM, status cancellation, refund offset, and category priority',()=>{
 const pre=Array.from({length:12},(_,i)=>[`title ${i}`]);
 const rows=[...pre,['날짜','가맹점','금액','분류','취소여부'],['2026-12-15','Ａ Cafe','100','CSV','N'],['2026-12-16','A Cafe','-100','CSV','N'],['2026-12-17','Canceled','500','CSV','취소'],['2026-12-18','Rule Shop','200','CSV','N'],['2026-12-19','CSV Shop','300','CSV','N'],['2026-12-20','Default Shop','400','?', 'N']];
 assert.equal(buildImportPreview({rows:[['x'],...pre,['날짜','상호','금액']]}).columns.headerRow,13);
 const p=buildImportPreview({rows, rules:[{key:'rule shop',categoryId:'rule-id'}],categories:[{id:'csv-id',kind:'expense',name:'CSV'}],makeId:(()=>{let n=0;return()=>String(++n)})()});
 assert.deepEqual(p.rows.map(x=>x.reason),['승인취소로 상쇄','승인취소(원거래 상쇄)','승인취소 건 제외','','','']);
 assert.equal(p.counts.ok,3);assert.equal(p.counts.invalid,3);
 assert.equal(p.rows[3].tx.categoryId,'rule-id');assert.equal(p.rows[3].categorySource,'rule');assert.equal(p.rows[4].categorySource,'csv');assert.equal(p.rows[5].categorySource,'default');
 assert.equal(decodeCsvBuffer(new TextEncoder().encode('\uFEFFdate,merchant,amount\r\n2026-12-15,"A, B",100\r\n')).startsWith('date,'),true);
});
