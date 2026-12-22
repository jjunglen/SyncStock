import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The app's own screens (src/). They share the site's styles and size
// charts straight from ../client, so there's one design to keep up.
export default defineConfig({
  base: "./",
  plugins: [react()],
  resolve: { dedupe: ["react", "react-dom", "react-icons"] },
  server: { port: 5180, strictPort: true, fs: { allow: [".."] } },
  build: { target: ["es2020", "safari16"], outDir: "dist", emptyOutDir: true },
});
