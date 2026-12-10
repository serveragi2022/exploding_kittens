// Root app = "all-in-one" preview wrapper around ./frontend (the real Next.js frontend) and
// ./backend (the real Express + Socket.IO server, booted by src/instrumentation.js).
// Browser -> this server -> proxied to the loopback backend, so only one public port is needed.
const embedded = process.env.EMBED_BACKEND !== "false";
const backend = process.env.EMBEDDED_BACKEND_URL || `http://127.0.0.1:${process.env.EMBEDDED_BACKEND_PORT || 4000}`;

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  skipTrailingSlashRedirect: true, // socket.io uses "/socket.io/?EIO=4..." (trailing slash is significant)
  async rewrites() {
    if (!embedded) return [];
    return {
      beforeFiles: [
        { source: "/socket.io", destination: `${backend}/socket.io/` },
        { source: "/socket.io/:path*", destination: `${backend}/socket.io/:path*` },
      ],
      afterFiles: [{ source: "/api/:path*", destination: `${backend}/api/:path*` }],
      fallback: [],
    };
  },
};

export default nextConfig;
