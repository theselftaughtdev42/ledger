import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, Vite serves the app and forwards /api to FastAPI on :8000.
// `npm run build` writes into backend/static so FastAPI serves everything.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://localhost:8000" } },
  build: { outDir: "../backend/static", emptyOutDir: true },
});
