// Stands in for client/src/lib/api.js: the merchant's calls are answered
// here, a shopper's by the app prototype's answers. Nothing leaves the page.
import { answer as shopper, boot } from "../prototype/demo.js";
import { answer as merchant } from "./merchant.js";

export const API_URL = "https://api.example/api";
const call = (method) => async (path, a, b) => {
  const body = method === "GET" || method === "DELETE" ? a?.data : a;
  await new Promise((r) => setTimeout(r, method === "GET" ? 60 : 350));
  const { status, body: data } = boot.store ? shopper(method, path, body, { store: boot.store }) : merchant(method, path, body || {});
  const config = method === "GET" || method === "DELETE" ? a : b;
  if (method !== "GET") setTimeout(() => window.dispatchEvent(new Event("demo-saved")), 0);
  if (status >= 400) throw Object.assign(new Error(data.message), { response: { status, data } });
  return { status, data: config?.transformResponse ? JSON.stringify(data) : structuredClone(data) };
};
export default { defaults: { baseURL: API_URL }, get: call("GET"), post: call("POST"), put: call("PUT"), delete: call("DELETE") };
