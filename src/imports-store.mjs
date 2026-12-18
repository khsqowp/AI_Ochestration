import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import crypto from "node:crypto";
import path from "node:path";
import { dataDir, readState, runExclusive, safeUserId, userQueueKey } from "./db.mjs";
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

export function stripUnknownImportIds(userId, state) {
  // 업로드와 같은 사용자별 락 안에서 확인한다(업로드가 만드는 중인 디렉터리를 "모르는 ID"로 오판하지 않도록).
  return runExclusive(`imports:${safeUserId(userId)}`, async () => {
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
  });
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

const HEADER = ["날짜", "시간", "상호", "금액", "카테고리", "더치페이(분담인원)", "메모"];
const withId = (e) => ({ id: e.id, ...pick(e) });

// 한 import의 파생 파일(baseline/last/deleted.json, current.csv, deleted.csv)을 갱신한다. meta가 없으면 false.
async function regenerateOne(userId, importId, oldState, newState, now) {
  const dir = importDir(userId, importId);
  if (!dir || !(await readImportMeta(userId, importId))) return false;
  const after = entriesOf(newState, importId);
  const before = entriesOf(oldState, importId);
  const baselineFile = path.join(dir, "baseline.json");
  let baseline = await readJson(baselineFile, null);
  if (!baseline) {
    baseline = [...(before.size ? before : after).values()].map(withId);
    try { await writeFile(baselineFile, JSON.stringify(baseline), { flag: "wx", mode: 0o600 }); } catch (error) { if (error.code !== "EEXIST") throw error; }
  }
  const baseById = new Map(baseline.map((e) => [e.id, e]));
  const lastById = new Map((await readJson(path.join(dir, "last.json"), [])).map((e) => [e.id, e]));
  const log = await readJson(path.join(dir, "deleted.json"), []);
  const logged = new Set(log.map((x) => x.entry.id));
  // 삭제 로그에는 지워지기 "직전의 마지막 값"을 남긴다(이전 상태 > 마지막 재생성 시점 값 > 최초 baseline 순).
  for (const id of new Set([...baseById.keys(), ...lastById.keys()])) {
    if (after.has(id) || logged.has(id)) continue;
    const prior = before.get(id);
    log.push({ entry: prior ? withId(prior) : lastById.get(id) ?? baseById.get(id), deletedAt: now().toISOString() });
  }
  const rows = [...after.values()].sort((a, b) => `${a.date} ${a.time ?? ""}`.localeCompare(`${b.date} ${b.time ?? ""}`)).map((e) => {
    const base = baseById.get(e.id);
    const modified = !base || JSON.stringify(pick(base)) !== JSON.stringify(pick(e));
    return [e.date, e.time ?? "", e.note ?? "", e.amount, categoryName(newState, e.categoryId), e.splitCount ?? "", "", modified ? "Y" : "N"];
  });
  await writeAtomic(path.join(dir, "deleted.json"), JSON.stringify(log));
  await writeAtomic(path.join(dir, "last.json"), JSON.stringify([...after.values()].map(withId)));
  await writeAtomic(path.join(dir, "current.csv"), toCsv([[...HEADER, "수정여부"], ...rows]));
  await writeAtomic(path.join(dir, "deleted.csv"), toCsv([[...HEADER, "삭제일시"], ...log.map(({ entry: e, deletedAt }) => [e.date, e.time ?? "", e.note ?? "", e.amount, categoryName(newState, e.categoryId), e.splitCount ?? "", "", deletedAt])]));
  return true;
}

const dirtyFile = (userId, importId) => path.join(importDir(userId, importId), "dirty.json");

export async function dirtyImportIds(userId) {
  let names;
  try { names = await readdir(userImportsDir(userId)); } catch (error) { if (error.code === "ENOENT") return []; throw error; }
  const out = [];
  for (const name of names.filter((n) => UUID_RE.test(n))) {
    try { await stat(dirtyFile(userId, name)); out.push(name); } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  return out;
}

function logFailure(code, userId, importId, error) {
  // 금액/상호 등은 로그에 남기지 않는다. 식별자와 오류 종류만.
  console.error(JSON.stringify({ level: "error", code, userId, importId, errno: error?.code, message: String(error?.message ?? error) }));
}

// 변경된(+이전에 실패해 dirty로 표시된) import의 파생 파일을 갱신한다. 하나가 실패해도 나머지는 계속하고,
// 실패한 것은 dirty.json으로 표시해 다음 PUT/GET/기동 시 재시도한다(상태 파일은 이미 저장됨 — 진실의 원천).
export async function regenerateImports(userId, oldState, newState, { now = () => new Date(), dirtyOnly = false } = {}) {
  const ids = new Set(dirtyOnly ? [] : changedImportIds(oldState, newState));
  for (const id of await dirtyImportIds(userId)) ids.add(id);
  const done = [], failed = [];
  for (const importId of ids) {
    try {
      await regenerateOne(userId, importId, oldState, newState, now);
      await rm(dirtyFile(userId, importId), { force: true });
      done.push(importId);
    } catch (error) {
      logFailure("derived_files_failed", userId, importId, error);
      failed.push(importId);
      try { await writeAtomic(dirtyFile(userId, importId), JSON.stringify({ since: now().toISOString(), reason: String(error?.code ?? "error") })); }
      catch (markError) { logFailure("dirty_mark_failed", userId, importId, markError); }
    }
  }
  return { done, failed };
}

// 상태 파일이 이미 저장된 뒤 dirty import만 다시 만든다(GET /api/imports, 다운로드, 기동 스윕에서 호출).
export async function retryDirtyImports(userId) {
  if (!(await dirtyImportIds(userId)).length) return { done: [], failed: [] };
  return runExclusive(userQueueKey(userId), async () => {
    const state = await readState(userId);
    if (!state) return { done: [], failed: [] };
    return regenerateImports(userId, null, state, { dirtyOnly: true });
  });
}

export async function sweepDirtyImports() {
  let users;
  try { users = await readdir(path.resolve(dataDir(), "imports")); } catch (error) { if (error.code === "ENOENT") return { regenerated: 0, failed: 0 }; throw error; }
  let regenerated = 0, failed = 0;
  for (const user of users) {
    try {
      const result = await retryDirtyImports(user);
      regenerated += result.done.length; failed += result.failed.length;
    } catch (error) { logFailure("sweep_failed", user, null, error); failed += 1; }
  }
  return { regenerated, failed };
}
