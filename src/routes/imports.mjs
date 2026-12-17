import express from "express";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { QuotaError, createImport, importDir, listImports, readImportMeta } from "../imports-store.mjs";

function decodesAsText(buffer) {
  if (buffer.includes(0)) return null;
  for (const encoding of ["utf-8", "euc-kr"]) {
    try { new TextDecoder(encoding, { fatal: true }).decode(buffer); return encoding; } catch { /* next */ }
  }
  return null;
}

function parseCounts(header) {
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

function sendCsv(res, buffer, importId, kind, encoding) {
  res.set({
    "Content-Type": `text/csv; charset=${encoding === "euc-kr" ? "euc-kr" : "utf-8"}`,
    "Content-Disposition": `attachment; filename="import-${importId.slice(0, 8)}-${kind}.csv"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
  });
  res.send(buffer);
}

export function importsRouter() {
  const router = express.Router();
  router.post("/api/imports", express.raw({ type: () => true, limit: "5mb" }), async (req, res) => {
    const buffer = req.body;
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) return res.status(400).json({ error: "파일이 비어 있습니다." });
    const encoding = decodesAsText(buffer);
    if (!encoding) return res.status(415).json({ error: "텍스트(CSV) 파일만 업로드할 수 있습니다." });
    const counts = parseCounts(req.get("x-import-counts"));
    if (!counts) return res.status(400).json({ error: "행 개수 정보가 올바르지 않습니다." });
    let filename = "upload.csv";
    try { filename = decodeURIComponent(req.get("x-filename") ?? ""); } catch { /* keep default */ }
    try {
      const { meta, duplicateOf } = await createImport(req.userId, { buffer, filename, counts, encoding });
      res.status(201).json({ importId: meta.importId, duplicateOf, bytes: meta.bytes, sha256: meta.sha256 });
    } catch (error) {
      if (error instanceof QuotaError) return res.status(413).json({ error: error.message });
      throw error;
    }
  });

  router.get("/api/imports", async (req, res) => {
    res.json({ imports: await listImports(req.userId) });
  });

  router.get("/api/imports/:id/:kind", async (req, res) => {
    const kind = { "original.csv": "original", "current.csv": "current", "deleted.csv": "deleted" }[req.params.kind];
    const dir = importDir(req.userId, req.params.id);
    const meta = dir && kind ? await readImportMeta(req.userId, req.params.id) : null;
    if (!meta) return res.status(404).json({ error: "찾을 수 없습니다." });
    try {
      const buffer = await readFile(path.join(dir, `${kind}.csv`));
      sendCsv(res, buffer, meta.importId, kind, kind === "original" ? meta.encoding : "utf-8");
    } catch (error) {
      if (error.code === "ENOENT") return res.status(404).json({ error: "아직 수정 내역이 없습니다. 원본을 받으세요." });
      throw error;
    }
  });
  return router;
}
