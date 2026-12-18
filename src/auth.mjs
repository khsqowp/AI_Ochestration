import jwt from "jsonwebtoken";

const COOKIE_NAME = "orchestration_session";

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try { out[key] = decodeURIComponent(value); } catch { out[key] = value; }
  }
  return out;
}

const MIN_SECRET_BYTES = 32;
const MAX_TOKEN_LIFETIME_SECONDS = 8 * 24 * 3600; // 메인 앱은 7일 토큰을 발급한다. 그보다 훨씬 긴 토큰은 거부.
const MAX_TOKEN_CHARS = 4096;
const SUB_RE = /^[A-Za-z0-9_-]{1,64}$/;
const ROLE_RE = /^[A-Za-z0-9_]{0,32}$/;

function secretProblem() {
  const secret = process.env.JWT_SECRET;
  if (!secret) return "JWT_SECRET is not set";
  if (Buffer.byteLength(secret) < MIN_SECRET_BYTES) return `JWT_SECRET is shorter than ${MIN_SECRET_BYTES} bytes`;
  return null;
}

// 프로세스 시작 시 호출한다: 설정이 잘못됐으면 listen 전에 죽는다(컨테이너 재시작 정책이 드러낸다).
export function assertAuthConfig() {
  const problem = secretProblem();
  if (problem) throw new Error(problem);
}

let misconfigLogged = false;
function reject(req, res, status, error, reason) {
  req.auditReason = reason; // 감사 로그용 사유 코드(토큰 내용은 절대 담지 않는다)
  res.status(status).json({ error });
}

function validClaims(claims, nowSeconds) {
  if (!claims || typeof claims !== "object") return "bad-claims";
  if (!Number.isFinite(claims.exp)) return "no-exp";
  if (claims.exp - nowSeconds > MAX_TOKEN_LIFETIME_SECONDS) return "exp-too-far";
  if (typeof claims.sub !== "string" || !SUB_RE.test(claims.sub)) return "bad-sub";
  if (claims.role !== undefined && (typeof claims.role !== "string" || !ROLE_RE.test(claims.role))) return "bad-role";
  return null;
}

export function requireAuth(req, res, next) {
  const problem = secretProblem();
  if (problem) {
    if (!misconfigLogged) { misconfigLogged = true; console.error(JSON.stringify({ level: "error", code: "server_misconfigured", detail: problem })); }
    return reject(req, res, 500, "server misconfigured", "misconfigured");
  }
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  if (!token) return reject(req, res, 401, "not authenticated", "no-token");
  if (token.length > MAX_TOKEN_CHARS) return reject(req, res, 401, "invalid session", "token-too-long");
  let claims;
  try {
    // Ochestration 메인 앱(JwtService.java)과 동일한 비밀키로 서명을 검증한다. jjwt의
    // Keys.hmacShaKeyFor()는 JWT_SECRET 길이에 따라 HS256/384/512 중 하나를 자동으로 고르므로
    // (현재 86바이트 시크릿 → HS512) 하나로 고정하지 않고 HMAC 계열 전부를 허용한다.
    claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256", "HS384", "HS512"] });
  } catch (error) {
    return reject(req, res, 401, "invalid session", error?.name === "TokenExpiredError" ? "expired" : "invalid-token");
  }
  const invalid = validClaims(claims, Math.floor(Date.now() / 1000));
  if (invalid) return reject(req, res, 401, "invalid session", invalid);
  req.userId = claims.sub;
  req.role = claims.role ?? "";
  next();
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.role !== "ADMIN") return reject(req, res, 403, "admin access required", "not-admin");
    next();
  });
}
