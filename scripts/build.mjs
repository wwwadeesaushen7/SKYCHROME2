import * as esbuild from "esbuild";
import { cp, rm, mkdir, copyFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { decodeAllPbrTextures } from "./pbr-textures.mjs";
const root = path.resolve(import.meta.dirname, "..");
const out = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, "dist");
const inside=(parent,child)=>{const x=path.relative(parent,child);return x===""||(x!==".."&&!x.startsWith(`..${path.sep}`)&&!path.isAbsolute(x))};
if(inside(out,root)||["src","public","scripts","tests","texture-data","node_modules",".git"].some(d=>inside(path.join(root,d),out))) throw new Error(`Refusing unsafe output directory: ${out}`);
if ((await stat(out).catch(() => null))?.isFile()) throw new Error(`Refusing unsafe output directory: ${out}`);
await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, "assets"), { recursive: true });
await cp(path.join(root, "public"), out, { recursive: true });
// Round 9: decode generated PBR textures from base64 text storage,
// validating base64/JPEG/bytes/SHA-256/dimensions against the manifest.
{
  const { files } = await decodeAllPbrTextures(root);
  const pbrOut = path.join(out, "textures", "pbr");
  await mkdir(pbrOut, { recursive: true });
  for (const { entry, data } of files)
    await writeFile(path.join(pbrOut, entry.file), data);
  await copyFile(
    path.join(root, "texture-data", "pbr", "manifest.json"),
    path.join(pbrOut, "manifest.json"),
  );
}
await copyFile(path.join(root, "index.html"), path.join(out, "index.html"));
for (const f of ["README.md", "CHANGELOG.md", "VALIDATION.md"]) {
  await copyFile(path.join(root, f), path.join(out, f));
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
