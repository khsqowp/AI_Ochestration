import express from "express";
import { readState, runExclusive, userQueueKey, writeStateRaw } from "../db.mjs";
import { audit } from "../audit.mjs";
import { HttpError } from "../errors.mjs";
import { regenerateImports, stripUnknownImportIds } from "../imports-store.mjs";
import { createDefaultState, sanitizeState } from "../../public/persistence.mjs";

const REQUIRED_KEYS = ["salary", "monthlyExpenses", "annualExpenses", "categories", "transactions"];
export const STATE_BODY_LIMIT = "10mb"; // 1b에서 최악 크기로 검증 (고유ID 64자 추가로 8mb에서 상향)
const SHRINK_MIN_BASE = 10; // 이보다 작은 장부는 정상적인 삭제까지 막지 않도록 면제
const SHRINK_RATIO = 0.5;

// 저장 파일 = 상태 + 서버 `revision`(없던 옛 파일은 0). 응답 본문에도 revision을 싣고 ETag로도 준다.
function splitRevision(stored) {
  if (!stored) return { state: null, revision: 0 };
  const { revision, ...state } = stored;
  return { state, revision: Number.isSafeInteger(revision) && revision >= 0 ? revision : 0 };
}

function requestedRevision(req) {
  const header = req.get("if-match");
  const raw = header !== undefined ? header.replace(/^W\//, "").replace(/^"(.*)"$/, "$1") : req.body?.revision;
  if (raw === undefined || raw === null || raw === "") throw new HttpError(428, "If-Match(revision)가 필요합니다.", "revision_required");
  const value = typeof raw === "number" ? raw : /^\d{1,15}$/.test(String(raw)) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(value) || value < 0) throw new HttpError(400, "revision 형식이 올바르지 않습니다.", "bad_revision");
  return value;
}

function requireJson(req, _res, next) {
  if (!req.is("application/json")) return next(new HttpError(415, "Content-Type은 application/json이어야 합니다.", "unsupported_media_type"));
  next();
}

function validateBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "상태는 JSON 객체여야 합니다.", "bad_state");
  const missing = REQUIRED_KEYS.filter((key) => !(key in body));
  if (missing.length || !Array.isArray(body.transactions) || !Array.isArray(body.categories)) throw new HttpError(400, "상태 형식이 올바르지 않습니다.", "bad_state");
}

function send(res, state, revision, warnings = []) {
  res.set("ETag", `"${revision}"`).json({ ...state, revision, ...(warnings.length ? { warnings } : {}) });
}

export function stateRouter() {
  const router = express.Router();
  router.get("/api/state", async (req, res) => {
    const { state, revision } = splitRevision(await readState(req.userId));
    send(res, state ? sanitizeState(state) : createDefaultState(), revision);
  });
  router.put("/api/state", requireJson, express.json({ limit: STATE_BODY_LIMIT }), async (req, res) => {
    validateBody(req.body);
    const expected = requestedRevision(req);
    const incoming = sanitizeState(req.body);
    const confirmShrink = req.get("x-confirm-shrink") === "yes";
    const result = await runExclusive(userQueueKey(req.userId), async () => {
      const { state: previous, revision } = splitRevision(await readState(req.userId));
      if (expected !== revision) throw new HttpError(409, "다른 곳에서 먼저 저장되었습니다. 최신 데이터를 불러오세요.", "revision_conflict", { revision });
      const sanitized = await stripUnknownImportIds(req.userId, incoming);
      const before = previous?.transactions?.length ?? 0;
      if (!confirmShrink && before >= SHRINK_MIN_BASE && sanitized.transactions.length < before * SHRINK_RATIO) {
        throw new HttpError(409, "한 번에 절반 넘게 줄어드는 저장은 확인 없이 허용되지 않습니다.", "shrink_confirmation_required", { revision });
      }
      const next = revision + 1;
      await writeStateRaw(req.userId, { ...sanitized, revision: next });
      // 파생 CSV 갱신 실패가 상태 저장을 막으면 안 된다(상태가 진실의 원천).
      const warnings = [];
      try {
        const { failed } = await regenerateImports(req.userId, previous, sanitized);
        if (failed.length) warnings.push({ code: "derived_files_failed", importIds: failed, message: "수정본 CSV 갱신에 실패했습니다. 저장은 완료됐고 자동으로 다시 시도합니다." });
      } catch (error) {
        console.error(JSON.stringify({ level: "error", code: "derived_files_failed", userId: req.userId, message: String(error?.message ?? error) }));
        warnings.push({ code: "derived_files_failed", importIds: [], message: "수정본 CSV 갱신에 실패했습니다. 저장은 완료됐고 자동으로 다시 시도합니다." });
      }
      return { sanitized, revision: next, warnings, before };
    });
    audit("state_write", { userId: req.userId, revision: result.revision, entries: result.sanitized.transactions.length, delta: result.sanitized.transactions.length - result.before });
    send(res, result.sanitized, result.revision, result.warnings);
  });
  return router;
}
