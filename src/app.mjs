import express from "express";
import path from "node:path";
import { errorHandler, notFoundApi } from "./error-handler.mjs";
import { requireAdmin } from "./auth.mjs";
import { audit, auditDenials } from "./audit.mjs";
import { createRateLimiters } from "./rate-limit.mjs";
import { requireSameOrigin } from "./origin-guard.mjs";
import { securityHeaders, staticHeaders } from "./security-headers.mjs";
import { importsRouter } from "./routes/imports.mjs";
import { stateRouter } from "./routes/state.mjs";

// 새 라우트는 반드시 requireAdmin 게이트 "뒤"에 마운트한다(test/gate.test.mjs가 강제).
export function createApp({ clock, limits, onRateLimited } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(auditDenials);
  app.get("/healthz", (_req, res) => { res.json({ status: "ok" }); });
  const limiters = createRateLimiters({ clock, limits, onLimited: (req, name) => { req.auditReason = name; onRateLimited?.(req, name); } });
  app.use(limiters.general);
  app.use(requireAdmin);
  app.use(requireSameOrigin);
  app.use(limiters.writes);
  app.use("/api", (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
  app.use(stateRouter());
  app.use(importsRouter());
  app.use(express.static(path.resolve(import.meta.dirname, "../public"), { setHeaders: staticHeaders }));
  app.use("/api", notFoundApi);
  app.use(errorHandler);
  return app;
}
