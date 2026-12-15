import * as esbuild from "esbuild";
import { cp, rm, mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const out = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, "dist");
await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, "assets"), { recursive: true });
await cp(path.join(root, "public"), out, { recursive: true });
await copyFile(path.join(root, "index.html"), path.join(out, "index.html"));
for (const f of ["README.md", "CHANGELOG.md", "VALIDATION.md"]) {
  try { await copyFile(path.join(root, f), path.join(out, f)); } catch {}
}
await esbuild.build({
  entryPoints: [path.join(root, "src/game.js")],
  bundle: true, splitting: true, format: "esm", platform: "browser",
  target: ["es2022"], minify: true, sourcemap: true,
  outdir: path.join(out, "assets"), entryNames: "index", chunkNames: "chunk-[hash]",
  loader: { ".woff2": "file" }, assetNames: "[name]-[hash]",
  logLevel: "info",
});
console.log(`Built ${out}`);
