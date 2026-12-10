// Sandbox / all-in-one mode: boot the real Express + Socket.IO backend (./backend) inside the
// Next.js server process on a loopback port. next.config.mjs proxies /socket.io and /api/* to it,
// so the browser only ever talks to ONE origin. On Render the two services are deployed
// separately (see README) and EMBED_BACKEND=false turns this hook into a no-op.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
