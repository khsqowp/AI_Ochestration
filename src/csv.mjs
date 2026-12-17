// 서버가 쓰는 모든 CSV는 여기를 거친다: UTF-8 BOM(엑셀 한글), CRLF, 따옴표 이스케이프,
// 수식 주입 방어(= + - @ TAB CR 로 시작하는 셀 앞에 작은따옴표).
export function csvCell(value) {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows) {
  return `﻿${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
