import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [
    react(),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // React core + routing + state
          if (
            id.includes("node_modules/react/") ||
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/wouter/") ||
            id.includes("node_modules/@tanstack/react-query/") ||
            id.includes("node_modules/scheduler/")
          ) {
            return "vendor";
          }
          // MUI + Emotion (large, rarely changes)
          if (
            id.includes("node_modules/@mui/") ||
            id.includes("node_modules/@emotion/")
          ) {
            return "mui";
          }
          // ReactFlow (only used in designer pages)
          if (id.includes("node_modules/reactflow/") || id.includes("node_modules/@reactflow/")) {
            return "reactflow";
          }
          // Charts
          if (id.includes("node_modules/recharts/") || id.includes("node_modules/d3")) {
            return "charts";
          }
          // Radix UI primitives
          if (id.includes("node_modules/@radix-ui/")) {
            return "radix";
          }
        },
      },
    },
  },
  server: {
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
    proxy: {
      "/api/test-files": {
        target: (process.env.EXTERNAL_API_BASE_URL || "http://10.73.88.101:8000").split(",")[0].trim(),
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/test-files/, "/test-files"),
      },
    },
  },
});
