import express from "express";
import { readState, runExclusive, userQueueKey, writeStateRaw } from "../db.mjs";
import { regenerateImports, stripUnknownImportIds } from "../imports-store.mjs";
import { createDefaultState, sanitizeState } from "../../public/persistence.mjs";

export function stateRouter() {
  const router = express.Router();
  router.get("/api/state", async (req, res) => {
    const stored = await readState(req.userId);
    res.json(stored ? sanitizeState(stored) : createDefaultState());
  });
  router.put("/api/state", async (req, res) => {
    const sanitized = await stripUnknownImportIds(req.userId, sanitizeState(req.body));
    await runExclusive(userQueueKey(req.userId), async () => {
      const previous = await readState(req.userId);
      await writeStateRaw(req.userId, sanitized);
      // 파생 CSV 갱신 실패가 상태 저장을 막으면 안 된다(상태가 진실의 원천).
      try { await regenerateImports(req.userId, previous, sanitized); } catch (error) { console.error("regenerateImports failed", error); }
    });
    res.json(sanitized);
  });
  return router;
}
