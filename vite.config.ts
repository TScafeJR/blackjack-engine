import { defineConfig } from "vite";

// The demo page. `npm run demo` serves it; `npm run demo:build` writes a
// static site to dist-demo/ that any file host can serve.
export default defineConfig({
  root: "demo",
  base: "./",
  build: {
    outDir: "../dist-demo",
    emptyOutDir: true,
    target: "es2022",
  },
});
