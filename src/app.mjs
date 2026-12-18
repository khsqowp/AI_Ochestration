import express from "express";
import path from "node:path";
import { HttpError } from "./errors.mjs";
import { requireAdmin } from "./auth.mjs";
import { importsRouter } from "./routes/imports.mjs";
import { stateRouter } from "./routes/state.mjs";

// 새 라우트는 반드시 requireAdmin 게이트 "뒤"에 마운트한다(test/gate.test.mjs가 강제).
export function createApp() {
  const app = express();
  app.get("/healthz", (_req, res) => { res.json({ status: "ok" }); });
  app.use(requireAdmin);
  app.use("/api", (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
  app.use(stateRouter());
  app.use(importsRouter());
  app.use(express.static(path.resolve(import.meta.dirname, "../public")));
  app.use((error, _req, res, _next) => {
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message, code: error.code, ...error.extra });
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status >= 500) console.error(error);
    res.status(status).json({ error: status === 413 ? "요청이 너무 큽니다." : status < 500 ? "잘못된 요청입니다." : "서버 오류" });
  });
  return app;
}
