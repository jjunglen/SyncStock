import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const here = path.dirname(fileURLToPath(import.meta.url));
const client = path.resolve(here, "../../client");
const fromClient = createRequire(path.join(client, "package.json"));
const { default: tailwindcss } = await import(pathToFileURL(fromClient.resolve("@tailwindcss/vite")).href);

// Files swapped for pretend ones; every SyncStock screen is the code that ships
const SWAP = {
  [path.join(client, "src/lib/api.js")]: path.join(here, "api.js"),
  [path.join(client, "src/lib/shopifyAdmin.js")]: path.join(here, "admin.js"),
  [path.join(client, "src/lib/getSubdomain.js")]: path.resolve(here, "../prototype/subdomain.js"),
};
const swap = {
  name: "swap",
  enforce: "pre",
  async resolveId(id, from, options) {
    if (!from || !/(^|\/)(api|shopifyAdmin|getSubdomain)(\.js)?$/.test(id)) return null;
    const found = await this.resolve(id, from, { ...options, skipSelf: true });
    return (found && SWAP[path.normalize(found.id)]) || null;
  },
};

export default defineConfig({
  root: client,
  publicDir: false,
  plugins: [swap, react(), tailwindcss()],
  resolve: {
    alias: ["react-router-dom", "react-dom", "react-icons", "react"].map((name) => ({ find: new RegExp(`^${name}(?=/|$)`), replacement: path.join(client, "node_modules", name) })),
  },
  define: { "process.env.NODE_ENV": '"production"', "import.meta.env.VITE_BUILD_ID": '"demo"' },
  build: {
    outDir: path.join(here, "../dist-setup-demo"),
    emptyOutDir: true,
    assetsInlineLimit: 1e8,
    cssCodeSplit: false,
    target: ["es2022", "safari16"],
    lib: { entry: path.join(here, "inner.jsx"), formats: ["iife"], name: "SyncStockSetup", fileName: () => "inner.js", cssFileName: "inner" },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
