import { mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import { dataDir, runExclusive, safeUserId } from "./db.mjs";
import { toCsv } from "./csv.mjs";

// 레이아웃: DATA_DIR/imports/<userId>/<importId>/
//   original.csv (한 번만 'wx'로 기록, 이후 절대 수정 안 함, 0600), meta.json (wx),
//   baseline.json (wx, 이 업로드 항목의 최초 모습), deleted.json (추가만 되는 로그),
//   current.csv / deleted.csv (상태에서 파생, tmp+rename으로 원자적 교체).
// 앱 코드는 어떤 파일도 삭제하지 않는다.
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class QuotaError extends Error {}

const limits = () => ({
  count: Number(process.env.IMPORT_MAX_COUNT) || 500,
  bytes: Number(process.env.IMPORT_MAX_BYTES) || 200 * 1024 * 1024,
});

export function userImportsDir(userId) {
  return path.resolve(dataDir(), "imports", safeUserId(userId));
}

export function importDir(userId, importId) {
  if (typeof importId !== "string" || !UUID_RE.test(importId)) return null;
  const base = userImportsDir(userId);
  const dir = path.resolve(base, importId.toLowerCase());
  return dir.startsWith(base + path.sep) ? dir : null;
}

export function safeFilename(name) {
  const cleaned = String(name ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f/\\]/g, "").trim().slice(0, 120);
  return cleaned || "upload.csv";
}

async function writeAtomic(file, data) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  await writeFile(tmp, data, { mode: 0o600 });
  await rename(tmp, file);
}

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, "utf8")); } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

export async function listImports(userId) {
  let names;
  try { names = await readdir(userImportsDir(userId)); } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const metas = [];
  for (const name of names.filter((n) => UUID_RE.test(n))) {
    const dir = importDir(userId, name);
    const meta = await readJson(path.join(dir, "meta.json"), null);
    if (!meta) continue;
    let hasCurrent = true;
    try { await stat(path.join(dir, "current.csv")); } catch { hasCurrent = false; }
    metas.push({ ...meta, hasCurrent });
  }
  return metas.sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
}

export async function readImportMeta(userId, importId) {
  const dir = importDir(userId, importId);
  return dir ? readJson(path.join(dir, "meta.json"), null) : null;
}

export async function createImport(userId, { buffer, filename, counts, encoding }) {
  return runExclusive(`imports:${safeUserId(userId)}`, async () => {
    const existing = await listImports(userId);
    const max = limits();
    if (existing.length >= max.count) throw new QuotaError(`업로드 가능한 파일 수(${max.count}개)를 초과했습니다.`);
    const used = existing.reduce((sum, meta) => sum + (Number(meta.bytes) || 0), 0);
    if (used + buffer.length > max.bytes) throw new QuotaError(`업로드 저장 용량(${Math.round(max.bytes / 1048576)}MB)을 초과했습니다.`);
    const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
    const importId = crypto.randomUUID();
    const dir = importDir(userId, importId);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(path.join(dir, "original.csv"), buffer, { flag: "wx", mode: 0o600 });
    const meta = { importId, filename: safeFilename(filename), uploadedAt: new Date().toISOString(), sha256, bytes: buffer.length, counts, encoding };
    await writeFile(path.join(dir, "meta.json"), JSON.stringify(meta), { flag: "wx", mode: 0o600 });
    return { meta, duplicateOf: existing.filter((m) => m.sha256 === sha256).map((m) => m.importId) };
  });
}

export async function stripUnknownImportIds(userId, state) {
  const ids = [...new Set((state.transactions ?? []).map((t) => t.importId).filter(Boolean))];
  if (!ids.length) return state;
  const known = new Set();
  for (const id of ids) if (await readImportMeta(userId, id)) known.add(id);
  return {
    ...state,
    transactions: state.transactions.map((t) => {
      if (!t.importId || known.has(t.importId)) return t;
      const { importId, ...rest } = t;
      return rest;
    }),
  };
}

const FIELDS = ["date", "time", "note", "amount", "categoryId", "splitCount"];
const pick = (entry) => Object.fromEntries(FIELDS.map((key) => [key, entry[key] ?? null]));
const categoryName = (state, id) => state?.categories?.find((c) => c.id === id)?.name ?? id ?? "";
const entriesOf = (state, importId) => new Map((state?.transactions ?? []).filter((t) => t.importId === importId).map((t) => [t.id, t]));

function changedImportIds(oldState, newState) {
  const ids = new Set([...(oldState?.transactions ?? []), ...(newState?.transactions ?? [])].map((t) => t.importId).filter(Boolean));
  return [...ids].filter((id) => {
    const before = entriesOf(oldState, id);
    const after = entriesOf(newState, id);
    if (before.size !== after.size) return true;
    for (const [entryId, entry] of after) {
      const prior = before.get(entryId);
      if (!prior || JSON.stringify(pick(prior)) !== JSON.stringify(pick(entry))
        || categoryName(oldState, prior.categoryId) !== categoryName(newState, entry.categoryId)) return true;
    }
    return false;
  });
}

export async function regenerateImports(userId, oldState, newState, now = () => new Date()) {
  for (const importId of changedImportIds(oldState, newState)) {
    const dir = importDir(userId, importId);
    if (!dir || !(await readImportMeta(userId, importId))) continue;
    const after = entriesOf(newState, importId);
    const before = entriesOf(oldState, importId);
    const baselineFile = path.join(dir, "baseline.json");
    let baseline = await readJson(baselineFile, null);
    if (!baseline) {
      baseline = [...(before.size ? before : after).values()].map((e) => ({ id: e.id, ...pick(e) }));
      try { await writeFile(baselineFile, JSON.stringify(baseline), { flag: "wx", mode: 0o600 }); } catch (error) { if (error.code !== "EEXIST") throw error; }
    }
    const baseById = new Map(baseline.map((e) => [e.id, e]));
    const log = await readJson(path.join(dir, "deleted.json"), []);
    const logged = new Set(log.map((x) => x.entry.id));
    for (const entry of baseline) if (!after.has(entry.id) && !logged.has(entry.id)) log.push({ entry, deletedAt: now().toISOString() });
    const header = ["날짜", "시간", "상호", "금액", "카테고리", "더치페이(분담인원)", "메모"];
    const rows = [...after.values()].sort((a, b) => `${a.date} ${a.time ?? ""}`.localeCompare(`${b.date} ${b.time ?? ""}`)).map((e) => {
      const base = baseById.get(e.id);
      const modified = !base || JSON.stringify(pick(base)) !== JSON.stringify(pick(e));
      return [e.date, e.time ?? "", e.note ?? "", e.amount, categoryName(newState, e.categoryId), e.splitCount ?? "", "", modified ? "Y" : "N"];
    });
    await writeAtomic(path.join(dir, "deleted.json"), JSON.stringify(log));
    await writeAtomic(path.join(dir, "current.csv"), toCsv([[...header, "수정여부"], ...rows]));
    await writeAtomic(path.join(dir, "deleted.csv"), toCsv([[...header, "삭제일시"], ...log.map(({ entry: e, deletedAt }) => [e.date, e.time ?? "", e.note ?? "", e.amount, categoryName(newState, e.categoryId), e.splitCount ?? "", "", deletedAt])]));
  }
}
