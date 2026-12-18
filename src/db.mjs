import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

// 사용자당 데이터 용량이 작고(JSON 하나) 사용자 수도 하나뿐이라 SQLite/별도 DB 컨테이너 없이
// 파일 하나로 충분하다 — 과하게 설계하지 않는다.
export function dataDir() { return process.env.DATA_DIR || path.resolve("data"); }
const writeQueues = new Map();
// 잘못된 ID를 걸러서 "합치지" 않는다(서로 다른 sub가 같은 파일로 충돌하는 것을 막기 위해 던진다).
const USER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export function safeUserId(userId) { if (typeof userId !== "string" || !USER_ID_RE.test(userId)) throw new Error("invalid userId"); return userId; }
export async function runExclusive(key, fn) { const previous = writeQueues.get(key) ?? Promise.resolve(); const current = previous.catch(() => {}).then(fn); writeQueues.set(key, current); try { return await current; } finally { if (writeQueues.get(key) === current) writeQueues.delete(key); } }

function fileFor(userId) {
  // userId는 검증된 JWT의 sub(uuid)에서만 오지만, 방어적으로 한 번 더 걸러낸다.
  return path.join(dataDir(), `${safeUserId(userId)}.json`);
}

export async function readState(userId) {
  try {
    const raw = await readFile(fileFor(userId), "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export function userQueueKey(userId) { return fileFor(userId); }

async function writeAtomic(target, data) {
  const tmp = `${target}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  try {
    await writeFile(tmp, data, { mode: 0o600 });
    await rename(tmp, target); // 쓰다 중단돼도 기존 파일이 반쯤 깨진 채로 남지 않도록 원자적 교체
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => {}); // 이 호출이 만든 임시 파일만 정리
    throw error;
  }
}

// 호출자가 이미 runExclusive(userQueueKey(userId), ...) 안에 있을 때 쓴다(중첩 큐 데드락 방지).
// 교체 직전에 이전 파일을 `<userId>.json.bak`으로 원자적으로 보존한다(롤링 1개).
export async function writeStateRaw(userId, state) {
  const target = fileFor(userId);
  await mkdir(dataDir(), { recursive: true, mode: 0o700 });
  let previous = null;
  try { previous = await readFile(target); } catch (error) { if (error.code !== "ENOENT") throw error; }
  if (previous) await writeAtomic(`${target}.bak`, previous);
  await writeAtomic(target, JSON.stringify(state));
}

export async function writeState(userId, state) {
  return runExclusive(userQueueKey(userId), () => writeStateRaw(userId, state));
}
