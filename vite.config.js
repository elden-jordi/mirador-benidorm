import { defineConfig } from "vite";
import fs from "node:fs";
import path from "node:path";
import { renderers } from "./src/render.js";

const root = import.meta.dirname;
const partial = (name) => fs.readFileSync(path.join(root, "src/partials", name + ".html"), "utf8");

// Same header and footer on every page, written once in src/partials.
const partials = {
  name: "partials",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => html.replace(/<!-- @(\w+) -->/g, (_, name) => (renderers[name] ? renderers[name]() : partial(name))),
  },
  handleHotUpdate({ file, server }) {
    if (file.includes("partials") || file.endsWith("render.js") || file.endsWith("hotel.json")) server.ws.send({ type: "full-reload" });
  },
};

export default defineConfig({
  plugins: [partials],
  build: {
    chunkSizeWarningLimit: 700,
    target: "es2022",
    rollupOptions: {
      input: Object.fromEntries(
        ["index", "book", "manage", "legal", "staff", "404"].map((p) => [p, path.join(root, p + ".html")]),
      ),
    },
  },
});
