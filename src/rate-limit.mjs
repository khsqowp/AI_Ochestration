import net from "node:net";

// 의존성 없는 인메모리 토큰 버킷. capacity개까지 한꺼번에 허용하고 windowMs에 걸쳐 capacity개가 다시 찬다.
export function createTokenBucketLimiter({ capacity, windowMs, now = Date.now, maxKeys = 10_000 }) {
  const buckets = new Map(); // key -> { tokens, at }
  const perToken = windowMs / capacity;
  const refill = (b, t) => { b.tokens = Math.min(capacity, b.tokens + (t - b.at) / perToken); b.at = t; };
  function prune(t) {
    for (const [key, b] of buckets) { refill(b, t); if (b.tokens >= capacity) buckets.delete(key); }
    // 전부 활성이어도 메모리는 유한해야 한다: 가장 오래 들어온 키부터 버린다.
    for (const key of buckets.keys()) { if (buckets.size <= maxKeys) break; buckets.delete(key); }
  }
  return {
    take(key) {
      const t = now();
      if (buckets.size >= maxKeys) prune(t);
      let b = buckets.get(key);
      if (!b) { b = { tokens: capacity, at: t }; buckets.set(key, b); } else refill(b, t);
      if (b.tokens >= 1) { b.tokens -= 1; return { allowed: true }; }
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(((1 - b.tokens) * perToken) / 1000)) };
    },
    size: () => buckets.size,
  };
}

// Cloudflare 터널 뒤에서는 소켓 상대가 cloudflared 컨테이너(도커 사설망)다. 그 경우에만 CF-Connecting-IP를 믿는다.
// 공인 IP에서 직접 온 요청이 헤더로 IP를 위조하지 못한다.
const trusted = new net.BlockList();
for (const [addr, prefix] of [["127.0.0.0", 8], ["10.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16]]) trusted.addSubnet(addr, prefix, "ipv4");
trusted.addSubnet("::1", 128, "ipv6"); trusted.addSubnet("fc00::", 7, "ipv6");

const stripMapped = (ip) => ip.replace(/^::ffff:/i, "");
export function clientIp(peer, headers) {
  if (!peer) return "unknown";
  const socketIp = stripMapped(peer);
  const family = net.isIP(socketIp);
  if (!family) return "unknown";
  const forwarded = headers?.["cf-connecting-ip"];
  if (typeof forwarded === "string" && net.isIP(forwarded.trim()) && trusted.check(socketIp, family === 4 ? "ipv4" : "ipv6")) return forwarded.trim();
  return socketIp;
}

export const DEFAULT_LIMITS = { general: 600, statePut: 30, importPost: 20 };
const positive = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
// 환경변수로 조정 가능: RATE_LIMIT_GENERAL_PER_MIN, RATE_LIMIT_STATE_PUT_PER_MIN, RATE_LIMIT_IMPORT_POST_PER_HOUR
const envLimits = () => Object.fromEntries(Object.entries({ general: positive(process.env.RATE_LIMIT_GENERAL_PER_MIN), statePut: positive(process.env.RATE_LIMIT_STATE_PUT_PER_MIN), importPost: positive(process.env.RATE_LIMIT_IMPORT_POST_PER_HOUR) }).filter(([, v]) => v !== undefined));

// limits.general: 분당(IP별, /healthz 제외), statePut: 분당(IP+사용자), importPost: 시간당(IP+사용자).
export function createRateLimiters({ limits = {}, clock = { now: Date.now }, onLimited = () => {} } = {}) {
  const l = { ...DEFAULT_LIMITS, ...envLimits(), ...limits };
  const general = createTokenBucketLimiter({ capacity: l.general, windowMs: 60_000, now: clock.now });
  const statePut = createTokenBucketLimiter({ capacity: l.statePut, windowMs: 60_000, now: clock.now });
  const importPost = createTokenBucketLimiter({ capacity: l.importPost, windowMs: 3_600_000, now: clock.now });
  const deny = (req, res, name, result) => {
    onLimited(req, name);
    res.set("Retry-After", String(result.retryAfterSeconds));
    res.status(429).json({ error: "요청이 너무 많습니다. 잠시 후 다시 시도하세요.", code: "rate_limited" });
  };
  const ipOf = (req) => (req.clientIp ??= clientIp(req.socket?.remoteAddress, req.headers));
  return {
    // 인증 전: IP별 일반 제한
    general(req, res, next) {
      const result = general.take(ipOf(req));
      return result.allowed ? next() : deny(req, res, "general", result);
    },
    // 인증 후: 쓰기 경로별 제한
    writes(req, res, next) {
      const key = `${ipOf(req)}|${req.userId}`;
      const bucket = req.method === "PUT" && req.path === "/api/state" ? ["state-put", statePut]
        : req.method === "POST" && req.path === "/api/imports" ? ["import-post", importPost] : null;
      if (!bucket) return next();
      const result = bucket[1].take(key);
      return result.allowed ? next() : deny(req, res, bucket[0], result);
    },
  };
}
