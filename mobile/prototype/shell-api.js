// Stands in for mobile/src/api.js
import { answer, boot } from "./demo.js";

export async function ask(method, path, { body, store } = {}) {
  await new Promise((r) => setTimeout(r, 380));
  if (boot.offline) return { ok: false, status: 0, data: null, message: "We couldn't reach SyncStock. Check your connection and try again.", code: "" };
  const { status, body: json } = answer(method, path, body, { store, app: true });
  return { ok: status < 400, status, data: structuredClone(json.data), message: json.message || "", code: json.code || "" };
}
