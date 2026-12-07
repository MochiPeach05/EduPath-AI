/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://localhost:4000",
        changeOrigin: false
      }
    }
  },
  // npm run test:coverage -w @edupath/web: coverage of the source files (tests and fixtures left out), in coverage/.
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/**/*.fixture.ts", "src/**/*.d.ts"],
      reporter: ["text-summary", "json-summary", "json", "html"]
    }
  }
});

