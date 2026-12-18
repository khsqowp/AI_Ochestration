import express from "express";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { audit } from "../audit.mjs";
import { detectTextEncoding } from "../encoding.mjs";
import { HttpError } from "../errors.mjs";
import { ConflictError, QuotaError, createImport, importDir, listImports, readImportMeta, retryDirtyImports } from "../imports-store.mjs";

const CSV_TYPES = ["text/csv", "text/plain", "application/octet-stream"];
function requireCsvContentType(req, _res, next) {
  if (!req.is(CSV_TYPES)) return next(new HttpError(415, "Content-Type은 text/csv, text/plain, application/octet-stream 중 하나여야 합니다.", "unsupported_media_type"));
  next();
}

// X-Import-Counts는 참고용(advisory)이다. 형식이 맞으면 meta.clientCounts로만 보관하고 어떤 판단에도 쓰지 않는다.
function advisoryCounts(header) {
  try {
    const value = JSON.parse(header ?? "");
    const counts = {};
    for (const key of ["accepted", "duplicate", "invalid"]) {
      if (!Number.isInteger(value[key]) || value[key] < 0 || value[key] > 1_000_000) return null;
      counts[key] = value[key];
    }
    return counts;
  } catch { return null; }
}

// Map 조회: 사용자 입력이 Object.prototype 키(constructor, __proto__ ...)와 겹쳐도 항상 undefined.
const KINDS = new Map([["original.csv", "original"], ["current.csv", "current"], ["deleted.csv", "deleted"]]);

function sendCsv(res, buffer, importId, kind, encoding) {
  res.set({
    "Content-Type": `text/csv; charset=${encoding === "euc-kr" ? "euc-kr" : "utf-8"}`,
    "Content-Disposition": `attachment; filename="import-${importId.slice(0, 8)}-${kind}.csv"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
  });
  res.send(buffer);
}

function uploadError(error) {
  if (error instanceof QuotaError) return new HttpError(413, error.message, "quota_exceeded");
  if (error instanceof ConflictError) return new HttpError(409, error.message, "import_conflict");
  if (error?.code === "ENOSPC" || error?.code === "EDQUOT") return new HttpError(507, "서버 저장 공간이 부족합니다.", "storage_full");
  return error; // 그 밖의 오류는 전역 핸들러가 500 + requestId로 처리(내부 정보 비노출)
}

export function importsRouter() {
  const router = express.Router();
  router.post("/api/imports", requireCsvContentType, express.raw({ type: () => true, limit: "5mb" }), async (req, res) => {
    const buffer = req.body;
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new HttpError(400, "파일이 비어 있습니다.", "empty_file");
    const encoding = detectTextEncoding(buffer);
    if (!encoding) throw new HttpError(415, "텍스트(CSV) 파일만 업로드할 수 있습니다.", "not_text");
    let filename = "upload.csv";
    try { filename = decodeURIComponent(req.get("x-filename") ?? ""); } catch { /* 기본 이름 유지 */ }
    let result;
    try { result = await createImport(req.userId, { buffer, filename, clientCounts: advisoryCounts(req.get("x-import-counts")), encoding }); } catch (error) { throw uploadError(error); }
    const { meta, duplicateOf } = result;
    audit("import_created", { userId: req.userId, importId: meta.importId, sha256: meta.sha256, bytes: meta.bytes, rows: meta.counts.rows, duplicates: duplicateOf.length });
    res.status(201).json({ importId: meta.importId, duplicateOf, bytes: meta.bytes, sha256: meta.sha256, rows: meta.counts.rows });
  });

  router.get("/api/imports", async (req, res) => {
    await retryDirtyImports(req.userId).catch((error) => console.error(JSON.stringify({ level: "error", code: "retry_failed", message: String(error?.message ?? error) })));
    res.json({ imports: await listImports(req.userId) });
  });

  router.get("/api/imports/:id/:kind", async (req, res) => {
    const kind = KINDS.get(req.params.kind);
    const dir = importDir(req.userId, req.params.id);
    const meta = dir && kind ? await readImportMeta(req.userId, req.params.id) : null;
    if (!meta) throw new HttpError(404, "찾을 수 없습니다.", "not_found");
    if (kind !== "original") await retryDirtyImports(req.userId).catch(() => {}); // 실패는 retryDirtyImports가 이미 로그로 남김
    let buffer;
    try { buffer = await readFile(path.join(dir, `${kind}.csv`)); } catch (error) {
      if (error.code === "ENOENT") throw new HttpError(404, "아직 수정 내역이 없습니다. 원본을 받으세요.", "not_ready");
      throw error;
    }
    audit("download", { userId: req.userId, importId: meta.importId, kind });
    sendCsv(res, buffer, meta.importId, kind, kind === "original" ? meta.encoding : "utf-8");
  });
  return router;
}
