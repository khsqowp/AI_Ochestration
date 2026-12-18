import { createApp } from "./app.mjs";
import { sweepDirtyImports } from "./imports-store.mjs";

const PORT = process.env.PORT || 5555;
createApp().listen(PORT, () => {
  console.log(`ochestration_finance listening on :${PORT}`);
  sweepDirtyImports().then((r) => console.log(JSON.stringify({ msg: "dirty-import sweep", ...r })), (e) => console.error(JSON.stringify({ level: "error", code: "sweep_failed", message: String(e?.message ?? e) })));
});
