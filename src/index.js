import { createApp } from "./app.mjs";
import { audit, flushAudit } from "./audit.mjs";
import { assertAuthConfig } from "./auth.mjs";
import { dataDir } from "./db.mjs";
import { reportOrphanImports, sweepDirtyImports } from "./imports-store.mjs";
import { hardenDataPermissions } from "./permissions.mjs";

const logLine = (level, code, extra = {}) => (level === "error" ? console.error : console.log)(JSON.stringify({ level, code, ...extra }));

// 잡히지 않은 예외/거부는 상태를 신뢰할 수 없으므로 기록하고 비정상 종료한다(컨테이너 restart 정책이 되살린다).
function fatal(code, error) {
  logLine("error", code, { message: String(error?.message ?? error), stack: String(error?.stack ?? "").split("\n").slice(0, 8) });
  audit("process_fatal", { code });
  setTimeout(() => process.exit(1), 2000).unref();
  flushAudit().finally(() => process.exit(1));
}
process.on("uncaughtException", (error) => fatal("uncaught_exception", error));
process.on("unhandledRejection", (reason) => fatal("unhandled_rejection", reason));

// 설정이 잘못됐으면 listen 전에 죽는다(비밀키 누락/짧음 등). 사유는 로그/감사에만 남고 응답으로는 나가지 않는다.
try { assertAuthConfig(); } catch (error) {
  logLine("error", "startup_config_problem", { message: error.message });
  audit("startup_config_problem", { reason: "jwt-secret" });
  await flushAudit();
  process.exit(1);
}

const PORT = process.env.PORT || 5555;
logLine("info", "data_permissions", await hardenDataPermissions(dataDir()));
const server = createApp().listen(PORT, () => {
  logLine("info", "listening", { port: server.address().port });
  audit("startup", { count: server.address().port });
  sweepDirtyImports().then((r) => logLine("info", "dirty_import_sweep", r), (error) => logLine("error", "sweep_failed", { message: String(error?.message ?? error) }));
  reportOrphanImports().catch((error) => logLine("error", "orphan_scan_failed", { message: String(error?.message ?? error) }));
});

// docker stop(SIGTERM): 새 연결을 멈추고 진행 중인 요청을 마친 뒤 정상 종료한다. 5초 안에 끝나지 않으면 강제 종료.
function shutdown(signal) {
  logLine("info", "shutdown", { signal });
  setTimeout(() => process.exit(1), 5000).unref();
  server.close(() => flushAudit().finally(() => process.exit(0)));
  server.closeIdleConnections?.();
}
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => shutdown(signal));
