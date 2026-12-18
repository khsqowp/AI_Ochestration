// 모든 응답(헬스체크·정적·API·오류 포함)에 붙는 보안 헤더. 라우트보다 먼저 등록한다.
export const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

export function securityHeaders(req, res, next) {
  res.set({
    "Content-Security-Policy": CSP,
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Opener-Policy": "same-origin",
  });
  // Cloudflare 터널 뒤라 서버는 평문 HTTP를 본다. 원 요청이 https였을 때만 HSTS를 건다(로컬/헬스체크에는 불필요).
  if (req.get("x-forwarded-proto")?.split(",")[0].trim() === "https") res.set("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  next();
}

export function staticHeaders(res, filePath) {
  if (filePath.endsWith(".html")) res.setHeader("Cache-Control", "no-store");
}
