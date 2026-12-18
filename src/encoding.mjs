// 업로드 파일이 "텍스트 CSV"인지 판정한다. UTF-8은 엄격 디코더로, CP949(UHC)는 구조 검사로 확인한다.
// Node의 TextDecoder('euc-kr', {fatal})는 KS X 1001 밖의 유효한 확장 완성형(예: 0x818E)을 오류로 던져
// 정상 파일이 415가 되므로 쓰지 않는다. 브라우저(WHATWG) 디코더는 올바르게 처리한다.
function isStructurallyCp949(buffer) {
  for (let i = 0; i < buffer.length; i++) {
    const lead = buffer[i];
    if (lead < 0x80) continue;
    if (lead === 0x80 || lead === 0xff) return false;
    const trail = buffer[++i];
    if (trail === undefined) return false;
    if (!((trail >= 0x41 && trail <= 0x5a) || (trail >= 0x61 && trail <= 0x7a) || (trail >= 0x81 && trail <= 0xfe))) return false;
  }
  return true;
}

export function detectTextEncoding(buffer) {
  if (buffer.includes(0)) return null;
  try { new TextDecoder("utf-8", { fatal: true }).decode(buffer); return "utf-8"; } catch { /* CP949 후보 */ }
  return isStructurallyCp949(buffer) ? "euc-kr" : null;
}
