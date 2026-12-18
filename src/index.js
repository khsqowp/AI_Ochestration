import { createApp } from "./app.mjs";
import { assertAuthConfig } from "./auth.mjs";
import { dataDir } from "./db.mjs";
import { hardenDataPermissions } from "./permissions.mjs";
import { sweepDirtyImports } from "./imports-store.mjs";

assertAuthConfig(); // 비밀키 누락/짧음이면 listen 전에 종료
const PORT = process.env.PORT || 5555;
console.log(JSON.stringify({ msg: "data permissions", ...(await hardenDataPermissions(dataDir())) }));
createApp().listen(PORT, () => {
  console.log(`ochestration_finance listening on :${PORT}`);
  sweepDirtyImports().then((r) => console.log(JSON.stringify({ msg: "dirty-import sweep", ...r })), (e) => console.error(JSON.stringify({ level: "error", code: "sweep_failed", message: String(e?.message ?? e) })));
});
