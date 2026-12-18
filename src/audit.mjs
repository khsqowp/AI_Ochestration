import { mkdir, open, rename, stat } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "./db.mjs";

// 감사 로그: JSON 한 줄 = 이벤트 하나. stdout(docker logs)과 DATA_DIR/audit.log(0600, 크기 순환)에 같이 남긴다.
// 필드는 허용 목록만 기록한다 — 금액·상호·메모·토큰·쿠키가 로그에 섞일 길이 없다.
const ALLOWED = new Set(["userId", "ip", "method", "path", "status", "reason", "code", "revision", "entries", "delta", "importId", "sha256", "bytes", "rows", "duplicates", "kind", "limit", "count", "orphans", "detail"]);
const MAX_VALUE_CHARS = 200;

let sink = process.env.NODE_TEST_CONTEXT && process.env.AUDIT_STDOUT !== "1" ? () => {} : (line) => console.log(line);
export function setAuditSink(fn) { sink = fn; }

let chain = Promise.resolve();
export function flushAudit() { return chain; }

function clean(fields) {
  const out = {};
  for (const [key, value] of Object.entries(fields ?? {})) {
    if (!ALLOWED.has(key)) continue;
    if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    else if (typeof value === "string") out[key] = value.slice(0, MAX_VALUE_CHARS);
    else if (typeof value === "boolean") out[key] = value;
  }
  return out;
}

async function rotate(file, keep) {
  for (let i = keep - 1; i >= 1; i--) {
    try { await rename(`${file}.${i}`, `${file}.${i + 1}`); } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  await rename(file, `${file}.1`); // 가장 오래된 .keep은 rename이 덮어써서 사라진다
}

async function append(line) {
  const maxBytes = Number(process.env.AUDIT_MAX_BYTES) || 5 * 1024 * 1024;
  const keep = Number(process.env.AUDIT_KEEP) || 5;
  const dir = dataDir(), file = path.join(dir, "audit.log");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  let size = 0;
  try { size = (await stat(file)).size; } catch (error) { if (error.code !== "ENOENT") throw error; }
  if (size > 0 && size + Buffer.byteLength(line) > maxBytes) await rotate(file, keep);
  const handle = await open(file, "a", 0o600);
  try { await handle.appendFile(line); } finally { await handle.close(); }
}

// 호출자는 절대 막히거나 던지지 않는다(로그 실패가 요청 실패가 되면 안 된다).
export function audit(event, fields) {
  const record = { ts: new Date().toISOString(), event, ...clean(fields) };
  const line = JSON.stringify(record);
  try { sink(line); } catch { /* 표준출력 실패는 무시 */ }
  chain = chain.then(() => append(`${line}\n`)).catch((error) => {
    console.error(JSON.stringify({ level: "error", code: "audit_write_failed", errno: error?.code }));
  });
}

// 요청 단위 보조: 거부 응답(401/403/409/413/415/429)을 사유 코드와 함께 기록한다.
const DENIAL_EVENTS = { 401: "auth_failure", 403: "forbidden", 429: "rate_limited" };
const REJECTED = new Set([409, 413, 415]);
export function auditDenials(req, res, next) {
  res.on("finish", () => {
    const event = DENIAL_EVENTS[res.statusCode] ?? (REJECTED.has(res.statusCode) ? "request_rejected" : null);
    if (!event) return;
    audit(event, { ip: req.clientIp, userId: req.userId, method: req.method, path: req.path, status: res.statusCode, reason: req.auditReason });
  });
  next();
}
