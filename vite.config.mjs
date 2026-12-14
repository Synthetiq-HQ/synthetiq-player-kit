import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    modulePreload: false,
    rollupOptions: {
      preserveEntrySignatures: "strict",
      input: { index: "src/index.ts", worker: "src/worker.ts" },
      output: { entryFileNames: "[name].js" },
    },
  },
});
