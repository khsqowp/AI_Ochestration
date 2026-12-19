import { h } from '../lib/dom.mjs';
import { openDialog } from '../lib/dialog.mjs';
import { decodeCsvBufferWithEncoding, parseCsvTextWithMeta, checkImportBuffer, buildImportPreview, commitImport } from '../csv-import.mjs';
import { uploadImportFile, attachImportId, importNotice } from './upload.mjs';

export async function openImportDialog(store, file) {
  let preview, buffer, encoding;
  try {
    buffer = await file.arrayBuffer();
    const unreadable = checkImportBuffer(buffer);
    const decoded = decodeCsvBufferWithEncoding(buffer);
    encoding = decoded.encoding;
    const state = store.get();
    if (unreadable) preview = { rows: [], counts: { ok: 0, duplicate: 0, invalid: 0 }, error: unreadable };
    else {
      const { rows, truncated } = parseCsvTextWithMeta(decoded.text);
      preview = buildImportPreview({ rows, truncated, existing: state.transactions, categories: state.categories, rules: state.merchantRules || [], makeId: () => crypto.randomUUID() });
    }
  } catch {
    preview = { rows: [], counts: { ok: 0, duplicate: 0, invalid: 0 }, error: '파일을 읽지 못했습니다' };
  }
  return openDialog({ title: 'CSV 가져오기', className: 'upload-dialog', build(body, { close }) {
    const message = h('p', { role: 'status', 'aria-live': 'polite' }, preview.error || '');
    body.append(message, h('p', {}, `인코딩 ${encoding || '확인 불가'} · 추가 ${preview.counts.ok} · 중복 ${preview.counts.duplicate} · 제외 ${preview.counts.invalid}${preview.counts.cancelExisting ? ` · 기존 내역 취소(삭제) ${preview.counts.cancelExisting}` : ''}`));
    if (preview.columns) body.append(h('p', {}, Object.entries(preview.columns.columns).filter(([key]) => key !== 'statusHeader').map(([key, value]) => `${({date:'날짜',time:'시간',merchant:'상호',amount:'금액',category:'분류',status:'취소여부'})[key] ?? key}: ${value === null || value === undefined ? '없음' : `${value + 1}열`}`).join(' · ')));
    const categoryName = (row) => store.get().categories.find((category) => category.id === row.tx?.categoryId)?.name || row.tx?.categoryId || '';
    const table = h('table', {}, h('thead', {}, h('tr', {}, ...['행', '결과', '사유', '상호', '금액', '분류 출처', '분류'].map((x) => h('th', {}, x)))), h('tbody', {}, ...preview.rows.slice(0, 200).map((row) => h('tr', {}, h('td', {}, row.line), h('td', {}, row.status === 'ok' ? '추가' : row.status === 'duplicate' ? '중복' : row.status === 'cancel-existing' ? '기존 내역 삭제' : '제외'), h('td', {}, row.reason || ''), h('td', {}, row.tx?.note || ''), h('td', {}, row.tx ? row.tx.amount.toLocaleString('ko-KR') : ''), h('td', {}, ({ rule: '규칙', csv: 'CSV', default: '기본' })[row.categorySource] || ''), h('td', {}, categoryName(row))))));
    body.append(table);
    if (preview.rows.length > 200) body.append(h('p', {}, '처음 200건만 표시합니다.'));
    const button = h('button', { type: 'button', class: 'btn btn-primary', disabled: !(preview.counts.ok || preview.counts.cancelExisting) || !!preview.error, onclick: async () => {
      button.disabled = true;
      const uploaded = await uploadImportFile(file, buffer, { accepted: preview.counts.ok, duplicate: preview.counts.duplicate, invalid: preview.counts.invalid }, encoding);
      if (!uploaded.ok) { message.textContent = uploaded.error; button.disabled = false; return; }
      const accepted = attachImportId(preview.rows.filter((row) => row.status === 'ok').map((row) => row.tx), uploaded.importId);
      const importedPreview = { ...preview, rows: preview.rows.filter((row) => row.status !== 'ok').concat(accepted.map((tx, index) => ({ ...preview.rows.filter((row) => row.status === 'ok')[index], tx }))) };
      store.update((state) => ({ ...state, transactions: commitImport(state, importedPreview) }));
      close({ added: accepted.length, cancelled: preview.counts.cancelExisting || 0, importId: uploaded.importId, duplicateOf: uploaded.duplicateOf ?? [], notice: importNotice({ added: accepted.length, cancelled: preview.counts.cancelExisting || 0, duplicateOf: uploaded.duplicateOf }) });
    } }, '확정');
    body.append(button);
  } }).then((result) => result);
}
