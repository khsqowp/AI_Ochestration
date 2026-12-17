import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

// 사용자당 데이터 용량이 작고(JSON 하나) 사용자 수도 하나뿐이라 SQLite/별도 DB 컨테이너 없이
// 파일 하나로 충분하다 — 과하게 설계하지 않는다.
const DATA_DIR = process.env.DATA_DIR || path.resolve("data");
const writeQueues = new Map();

function fileFor(userId) {
  // userId는 검증된 JWT의 sub(uuid)에서만 오지만, 방어적으로 한 번 더 걸러낸다.
  const safe = String(userId).replace(/[^a-zA-Z0-9-]/g, "");
  if (!safe) throw new Error("invalid userId");
  return path.join(DATA_DIR, `${safe}.json`);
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

export async function writeState(userId, state) {
  const target = fileFor(userId);
  const previous = writeQueues.get(target) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(async () => {
    await mkdir(DATA_DIR, { recursive: true });
    const tmp = `${target}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
    await writeFile(tmp, JSON.stringify(state));
    await rename(tmp, target); // 쓰다 중단돼도 기존 파일이 반쯤 깨진 채로 남지 않도록 원자적 교체
  });
  writeQueues.set(target, current);
  try { await current; } finally { if (writeQueues.get(target) === current) writeQueues.delete(target); }
}
