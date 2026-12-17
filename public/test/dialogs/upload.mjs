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
