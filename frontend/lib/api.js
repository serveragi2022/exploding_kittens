import { BACKEND_URL } from "./config";
export async function api(path) {
  const res = await fetch(`${BACKEND_URL}${path}`, { headers: { Accept: "application/json" } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(body.error || `Request failed (${res.status})`); e.status = res.status; throw e; }
  return body;
}
