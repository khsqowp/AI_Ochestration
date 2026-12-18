// CSRF/Origin 방어: 쿠키 인증이라 상태 변경 요청(GET/HEAD/OPTIONS 제외)은 같은 출처에서 온 것만 받는다.
// 1) 브라우저가 보내는 Sec-Fetch-Site가 있으면 그것이 기준(same-origin/none만 허용).
// 2) 없으면(구형 클라이언트) Origin이 허용 목록 또는 이 요청 자신의 출처(X-Forwarded-Proto/Host 반영)와 같아야 한다.
// 둘 다 없으면 거부한다(브라우저가 아닌 클라이언트는 이 앱에서 쓰기 권한이 없다).
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const DEFAULT_ORIGIN = "https://finance.khsqowp1.my";

export function allowedOrigins(env = process.env) {
  const list = (env.ALLOWED_ORIGINS || env.PUBLIC_ORIGIN || DEFAULT_ORIGIN).split(",").map((v) => v.trim().replace(/\/+$/, "")).filter(Boolean);
  return new Set(list);
}

function ownOrigin(req) {
  const first = (name) => req.get(name)?.split(",")[0].trim();
  const proto = first("x-forwarded-proto") || req.protocol;
  const host = first("x-forwarded-host") || req.get("host");
  return host ? `${proto}://${host}` : null;
}

export function requireSameOrigin(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const site = req.get("sec-fetch-site");
  if (site !== undefined) {
    if (site === "same-origin" || site === "none") return next();
    return reject(req, res, `sec-fetch-site:${site}`);
  }
  const origin = req.get("origin");
  if (origin && origin !== "null" && (allowedOrigins().has(origin) || origin === ownOrigin(req))) return next();
  return reject(req, res, origin ? "origin-mismatch" : "no-origin-info");
}

function reject(req, res, reason) {
  req.auditReason = reason;
  res.status(403).json({ error: "bad origin" });
}
