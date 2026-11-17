import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { createServer as createViteServer } from "vite";
import { type Server } from "http";
import viteConfig from "../vite.config";
import { nanoid } from "nanoid";

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function buildSitemapXml(origin: string, sitemapHtmlPath: string) {
  const sitemapHtml = await fs.promises.readFile(sitemapHtmlPath, "utf-8");
  const matches = sitemapHtml.matchAll(/<a\s+[^>]*href="(\/[^\"]*)"/g);
  const routePaths = Array.from(
    new Set(Array.from(matches, (match) => match[1]).filter(Boolean)),
  );

  const urlEntries = routePaths
    .map((routePath) => {
      const absoluteUrl = new URL(routePath, origin).toString();
      return `  <url>\n    <loc>${escapeXml(absoluteUrl)}</loc>\n  </url>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlEntries}\n</urlset>\n`;
}

function registerSitemapXmlRoute(app: Express, sitemapHtmlPath: string) {
  app.get("/sitemap.xml", async (req, res) => {
    try {
      const origin = `${req.protocol}://${req.get("host")}`;
      const xml = await buildSitemapXml(origin, sitemapHtmlPath);
      res.status(200).type("application/xml").send(xml);
    } catch {
      res.status(500).type("text/plain").send("Unable to generate sitemap.xml");
    }
  });
}

export async function setupVite(app: Express, server: Server) {
  const serverOptions = {
    middlewareMode: true,
    hmr: { server },
    allowedHosts: true as const,
  };

  const vite = await createViteServer({
    ...viteConfig,
    configFile: false,
    server: serverOptions,
    appType: "custom",
  });

  registerSitemapXmlRoute(
    app,
    path.resolve(import.meta.dirname, "..", "client", "public", "sitemap.html"),
  );

  app.use(vite.middlewares);

  // Serve sitemap.html directly — must come before the SPA catch-all so the
  // React app never intercepts it.
  app.get("/sitemap.html", (_req, res) => {
    res.sendFile(
      path.resolve(import.meta.dirname, "..", "client", "public", "sitemap.html"),
    );
  });

  // Serve help-guide.html directly — same reason as above.
  app.get("/help-guide.html", (_req, res) => {
    res.sendFile(
      path.resolve(import.meta.dirname, "..", "client", "public", "help-guide.html"),
    );
  });

  app.use("*", async (req, res, next) => {
    const url = req.originalUrl;

    try {
      const clientTemplate = path.resolve(
        import.meta.dirname,
        "..",
        "client",
        "index.html",
      );

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`,
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}

export function serveStatic(app: Express) {
  const distPath = path.resolve(import.meta.dirname, "public");

  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  registerSitemapXmlRoute(app, path.resolve(distPath, "sitemap.html"));

  app.use(express.static(distPath));

  // fall through to index.html if the file doesn't exist
  app.use("*", (_req, res) => {
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
