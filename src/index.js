import express from "express";
import path from "node:path";
import { requireAdmin } from "./auth.mjs";
import { readState, writeState } from "./db.mjs";
import { createDefaultState, sanitizeState } from "../public/persistence.mjs";

const app = express();
const PORT = process.env.PORT || 5555;

app.get("/healthz", (_req, res) => {
  res.json({ status: "ok" });
});

app.use(requireAdmin);
app.use(express.json({ limit: "256kb" }));
app.use(express.static(path.resolve(import.meta.dirname, "../public")));

app.get("/api/state", async (req, res) => {
  const stored = await readState(req.userId);
  res.json(stored ? sanitizeState(stored) : createDefaultState());
});

app.put("/api/state", async (req, res) => {
  const sanitized = sanitizeState(req.body);
  await writeState(req.userId, sanitized);
  res.json(sanitized);
});

app.listen(PORT, () => {
  console.log(`ochestration_finance listening on :${PORT}`);
});
