import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { APP_NAME, APP_TAGLINE } from "../../packages/shared/src/index.ts";

/** Manifest für "Zum Home-Bildschirm": eigenes App-Fenster, Name und Icons */
const manifest = () =>
  JSON.stringify(
    {
      name: APP_NAME,
      short_name: APP_NAME,
      description: APP_TAGLINE,
      lang: "de",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#fafaf9",
      theme_color: "#b91c1c",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        { src: "/favicon.svg", sizes: "any", type: "image/svg+xml" },
      ],
    },
    null,
    2,
  );

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      // Web-App-Manifest (Homescreen auf Android/iPhone) mit dem App-Namen aus packages/shared
      name: "web-manifest",
      configureServer(server) {
        server.middlewares.use("/manifest.webmanifest", (_req, res) => {
          res.setHeader("Content-Type", "application/manifest+json");
          res.end(manifest());
        });
      },
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "manifest.webmanifest", source: manifest() });
      },
    },
    {
      // App-Name aus packages/shared in die index.html einsetzen
      name: "app-name",
      transformIndexHtml: (html) => html.replaceAll("%APP_NAME%", APP_NAME).replaceAll("%APP_TAGLINE%", APP_TAGLINE),
    },
  ],
  server: {
    port: 5173,
    host: true,
    // In der Entwicklung leitet Vite API-Aufrufe an den Node-Server weiter
    proxy: { "/api": "http://localhost:3000" },
  },
});
