const API = "https://api.syncstock.io/api";

// Every answer comes back as { ok, status, data, message, code }. status 0:
// the phone couldn't reach us.
export async function ask(method, path, { body, token, store } = {}) {
  try {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(store && { "X-Store-Subdomain": store }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data: json.data, message: json.message || "", code: json.code || "" };
  } catch {
    return { ok: false, status: 0, data: null, message: "We couldn't reach SyncStock. Check your connection and try again.", code: "" };
  }
}
