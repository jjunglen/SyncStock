import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const here = path.dirname(fileURLToPath(import.meta.url));
const client = path.resolve(here, "../../client");
const fromClient = createRequire(path.join(client, "package.json"));
const { default: tailwindcss } = await import(pathToFileURL(fromClient.resolve("@tailwindcss/vite")).href);

// Files swapped for pretend ones; everything else is the code that ships
const SWAP = {
  [path.join(client, "src/lib/api.js")]: "store-api.js",
  [path.join(client, "src/lib/getSubdomain.js")]: "subdomain.js",
  [path.resolve(here, "../src/api.js")]: "shell-api.js",
  [path.resolve(here, "../src/phone.js")]: "phone.js",
};
const swap = {
  name: "swap",
  enforce: "pre",
  async resolveId(id, from, options) {
    if (!from || !/(^|\/)(api|getSubdomain|phone)(\.js)?$/.test(id)) return null;
    const found = await this.resolve(id, from, { ...options, skipSelf: true });
    const to = found && SWAP[path.normalize(found.id)];
    return to ? path.join(here, to) : null;
  },
};
// In the pretend phone the page has no address of its own
const search = {
  name: "search",
  transform: (code, id) => (id.replace(/\\/g, "/").endsWith("mobile/src/App.jsx") ? code.replaceAll("window.location.search", "window.__search").replace("window.history.replaceState(null, \"\", window.location.pathname);", "window.__search = \"\";") : null),
};

export default defineConfig({
  // Tailwind looks for class names from here
  root: client,
  publicDir: false,
  plugins: [swap, search, react(), tailwindcss()],
  resolve: {
    alias: ["react-router-dom", "react-dom", "react-icons", "react"].map((name) => ({ find: new RegExp(`^${name}(?=/|$)`), replacement: path.join(client, "node_modules", name) })),
  },
  define: { "process.env.NODE_ENV": '"production"', "import.meta.env.VITE_BUILD_ID": '"prototype"' },
  build: {
    outDir: path.join(here, "../dist-prototype"),
    emptyOutDir: true,
    assetsInlineLimit: 1e8,
    cssCodeSplit: false,
    target: ["es2022", "safari16"],
    lib: { entry: path.join(here, "inner.jsx"), formats: ["iife"], name: "SyncStockApp", fileName: () => "inner.js", cssFileName: "inner" },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
