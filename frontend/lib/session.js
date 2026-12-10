const key = (code) => `ek_session_${code}`;
export function saveSession(code, data) { try { localStorage.setItem(key(code), JSON.stringify(data)); } catch {} }
export function loadSession(code) { try { return JSON.parse(localStorage.getItem(key(code)) || "null"); } catch { return null; } }
export function clearSession(code) { try { localStorage.removeItem(key(code)); } catch {} }
export function loadProfile() { try { return JSON.parse(localStorage.getItem("ek_profile") || "{}"); } catch { return {}; } }
export function saveProfile(p) { try { localStorage.setItem("ek_profile", JSON.stringify(p)); } catch {} }
