import { createRequire } from "node:module";

async function boot() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.EMBED_BACKEND === "false") return;
  if (globalThis.__ekBackendStarted) return;
  globalThis.__ekBackendStarted = true;
  try {
    const req = createRequire(process.cwd() + "/");
    const { start } = req("./backend/src/server.js");
    await start({ embedded: true, port: Number(process.env.EMBEDDED_BACKEND_PORT || 4000) });
  } catch (e) {
    globalThis.__ekBackendStarted = false;
    console.error("[embedded-backend] failed to start", e);
  }
}

boot();
