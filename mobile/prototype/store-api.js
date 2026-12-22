// Stands in for client/src/lib/api.js: the same calls, answered on the spot
import { answer, boot } from "./demo.js";

export const API_URL = "https://api.example/api";
const call = (method) => async (path, a, b) => {
  const [body, config] = method === "GET" || method === "DELETE" ? [a?.data, a] : [a, b];
  await new Promise((r) => setTimeout(r, method === "GET" ? 60 : 220));
  if (boot.offline) throw Object.assign(new Error("Network Error"), { response: undefined });
  const { status, body: data } = answer(method, path, body, { store: boot.store });
  if (status >= 400) throw Object.assign(new Error(data.message), { response: { status, data } });
  return { status, data: config?.transformResponse ? JSON.stringify(data) : structuredClone(data) };
};
export default { get: call("GET"), post: call("POST"), put: call("PUT"), delete: call("DELETE") };
