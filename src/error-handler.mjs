import crypto from "node:crypto";
import { HttpError } from "./errors.mjs";

// 응답에는 status/code/message(+HttpError.extra)만 싣는다. 스택·경로 등 내부 정보는 로그에만 남기고,
// 5xx는 상관 ID(requestId)로 로그와 연결한다.
export function notFoundApi(_req, _res, next) { next(new HttpError(404, "찾을 수 없습니다.", "not_found")); }

export function errorHandler(error, req, res, _next) {
  if (res.headersSent) return;
  if (error instanceof HttpError) { req.auditReason = error.code; return res.status(error.status).json({ error: error.message, code: error.code, ...error.extra }); }
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
  if (status === 413) {
    const message = req.path.startsWith("/api/imports") ? "파일이 너무 큽니다(최대 5MB)." : "요청 본문이 너무 큽니다.";
    return res.status(413).json({ error: message, code: "payload_too_large" });
  }
  if (error?.type === "entity.parse.failed") return res.status(400).json({ error: "JSON 형식이 올바르지 않습니다.", code: "bad_json" });
  if (error?.type === "encoding.unsupported" || error?.type === "charset.unsupported") return res.status(415).json({ error: "지원하지 않는 인코딩입니다.", code: "unsupported_media_type" });
  if (status < 500) return res.status(status).json({ error: "잘못된 요청입니다.", code: "bad_request" });
  const requestId = crypto.randomUUID();
  console.error(JSON.stringify({ level: "error", msg: "unhandled", requestId, method: req.method, path: req.path, error: String(error?.stack ?? error) }));
  res.status(500).json({ error: "서버 오류", code: "internal_error", requestId });
}
