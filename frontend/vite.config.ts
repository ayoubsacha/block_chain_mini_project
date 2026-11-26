import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react(), tailwind()],
  publicDir: process.env.CIVIC_DEMO_PUBLIC_DIR || "public",
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/[\\/]node_modules[\\/](ethers[\\/]|@noble[\\/]|@adraffy[\\/])/.test(id)) return "ethereum";
        },
      },
    },
  },
  server: { port: 5173 },
});
