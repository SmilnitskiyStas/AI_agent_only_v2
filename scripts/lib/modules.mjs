// Optional features of the app live in modules/<id>/: module.yaml, server.mjs (routes, watch),
// panel.html and panel.js. The core knows nothing about a particular module.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT } from "./core.mjs";
import { parseYaml } from "./yaml.mjs";

export async function loadModules(root = ROOT, log = (m) => console.error(m)) {
  const base = join(root, "modules");
  const out = [];
  if (!existsSync(base)) return out;
  for (const d of readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
    const dir = join(base, d);
    if (!existsSync(join(dir, "module.yaml"))) continue;
    // a broken module is skipped: it must not take the whole app down
    try {
      const manifest = parseYaml(readFileSync(join(dir, "module.yaml"), "utf8"));
      if (manifest.id !== d) throw new Error(`id "${manifest.id}" does not match the folder`);
      const server = existsSync(join(dir, "server.mjs")) ? (await import(pathToFileURL(join(dir, "server.mjs")).href)).default : {};
      const own = new RegExp(`^(GET|POST) /api/${d}(/|$)`);
      const foreign = Object.keys(server.routes || {}).find((k) => !own.test(k));
      if (foreign) throw new Error(`route "${foreign}" is outside /api/${d}`);
      out.push({ ...manifest, dir, routes: server.routes || {}, watch: server.watch || null });
    } catch (e) {
      log(`module ${d} skipped: ${e.message}`);
    }
  }
  return out;
}

// Put each module's markup and script where the page expects them.
export function renderPage(page, modules) {
  const eol = page.includes("\r\n") ? "\r\n" : "\n";
  const join_ = (name) => modules.map((m) => join(m.dir, name)).filter(existsSync)
    .map((f) => readFileSync(f, "utf8").replace(/\r\n/g, "\n").replace(/\n/g, eol)).join("");
  return page
    .replace(`<!-- modules:panels -->${eol}`, () => join_("panel.html"))
    .replace(`// modules:scripts${eol}`, () => join_("panel.js"));
}
