import path from "path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const offlinePrecache: Plugin = {
  name: "stitchform-offline-precache",
  apply: "build",
  generateBundle(_options, bundle) {
    const assets = Object.values(bundle)
      .filter((output) => output.type === "chunk" ? !output.fileName.includes("_design-") : output.fileName.endsWith(".css"))
      .map((output) => `/${output.fileName}`);
    this.emitFile({ type: "asset", fileName: "precache-manifest.json", source: JSON.stringify(assets) });
  },
};

export default defineConfig({
  plugins: [
    // React Compiler auto-memoizes components: skip hand-written useMemo/useCallback.
    react({
      babel: {
        plugins: [["babel-plugin-react-compiler", {}]],
      },
    }),
    tailwindcss(),
    offlinePrecache,
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: process.env.PORT ? parseInt(process.env.PORT, 10) : 5173,
    strictPort: true,
    hmr: false,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
