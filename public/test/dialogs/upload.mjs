export function buildImportHeaders(file, { accepted, duplicate, invalid }, encoding) {
  return {
    'Content-Type': 'application/octet-stream',
    'X-Filename': encodeURIComponent(file.name),
    'X-Import-Counts': JSON.stringify({ accepted, duplicate, invalid }),
    'X-Import-Encoding': encoding,
  };
}

export async function uploadImportFile(file, buffer, counts, encoding, fetchFn = fetch) {
  try {
    const response = await fetchFn('/api/imports', {
      method: 'POST', credentials: 'include', body: buffer,
      headers: buildImportHeaders(file, counts, encoding),
    });
    const data = await response.json();
    return response.status === 201
      ? { ok: true, importId: data.importId, duplicateOf: data.duplicateOf }
      : { ok: false, error: typeof data.error === 'string' ? data.error : '업로드에 실패했습니다' };
  } catch {
    return { ok: false, error: '업로드에 실패했습니다' };
  }
}

export function attachImportId(txs, importId) {
  return txs.map((tx) => ({ ...tx, importId }));
}

// 가져오기 결과를 대화상자가 닫힌 뒤에도 남는 안내 문구로 만든다(중복 업로드 경고가 사라지지 않게).
export function importNotice({ added, cancelled = 0, duplicateOf }) {
  const base = `${added}건을 가져왔습니다.${cancelled ? ` 취소된 기존 내역 ${cancelled}건을 삭제했습니다.` : ''}`;
  return duplicateOf?.length ? `${base} 같은 파일을 이전에 업로드한 적이 있습니다(중복 가능성 — 원본은 별도로 보관됩니다).` : base;
}
