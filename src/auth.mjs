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

export function requireAuth(req, res, next) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    res.status(500).json({ error: "JWT_SECRET not configured" });
    return;
  }
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  if (!token) {
    res.status(401).json({ error: "not authenticated" });
    return;
  }
  try {
    // Ochestration 메인 앱(JwtService.java)과 동일한 비밀키로 서명을 검증한다. jjwt의
    // Keys.hmacShaKeyFor()는 JWT_SECRET 길이에 따라 HS256/384/512 중 하나를 자동으로 고르므로
    // (현재 86바이트 시크릿 → HS512) 하나로 고정하지 않고 HMAC 계열 전부를 허용한다.
    const claims = jwt.verify(token, secret, { algorithms: ["HS256", "HS384", "HS512"] });
    req.userId = claims.sub;
    req.role = claims.role;
    next();
  } catch {
    res.status(401).json({ error: "invalid session" });
  }
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.role !== "ADMIN") {
      res.status(403).json({ error: "admin access required" });
      return;
    }
    next();
  });
}
