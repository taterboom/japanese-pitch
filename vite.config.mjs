// Builds only the glass layer (web/glass/): React + the Liquid Glass kit, as one
// module and one stylesheet under dist/assets/. scripts/build.mjs then writes the
// page itself and links them in. The page works without this layer.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  root: "web/glass",
  base: "./",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../../dist",
    emptyOutDir: true,
    manifest: true,
    rollupOptions: { input: "web/glass/main.tsx" },
  },
});
