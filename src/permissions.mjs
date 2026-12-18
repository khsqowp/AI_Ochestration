import { chmod, lstat, readdir } from "node:fs/promises";
import path from "node:path";

// 저장소의 상태/백업/임시/업로드 파일은 0600, 디렉터리는 0700이어야 한다. 이미 있는 파일(예전 버전이 0644로 만든 것)을
// 기동 시 한 번 훑어 바로잡는다. 멱등이며 심볼릭 링크는 따라가지 않는다(링크 대상의 권한을 바꾸지 않는다).
export async function hardenDataPermissions(root) {
  let changed = 0, failed = 0;
  async function visit(target, wantMode) {
    let info;
    try { info = await lstat(target); } catch (error) { if (error.code === "ENOENT") return; throw error; }
    if (info.isSymbolicLink()) return;
    const isDir = info.isDirectory();
    if (!isDir && !info.isFile()) return;
    const want = isDir ? 0o700 : 0o600;
    if ((info.mode & 0o777) !== want) {
      // 소유자가 달라 chmod가 거부돼도 기동을 막지 않는다(소유자 이관 전의 root 파일). 로그로 드러낸다.
      try { await chmod(target, want); changed += 1; } catch (error) { failed += 1; console.error(JSON.stringify({ level: "error", code: "chmod_failed", errno: error.code, path: path.relative(root, target) })); }
    }
    if (isDir) for (const name of await readdir(target)) await visit(path.join(target, name));
  }
  await visit(root);
  return failed ? { changed, failed } : { changed };
}
