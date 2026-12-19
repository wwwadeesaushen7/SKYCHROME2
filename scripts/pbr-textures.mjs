// Round 9 generated PBR textures are stored as base64 text under
// texture-data/pbr/ (so they survive text-only source snapshots) and
// decoded into dist/textures/pbr/*.jpg at build time. Every file is
// validated against texture-data/pbr/manifest.json: strict base64,
// JPEG magic, byte count and SHA-256. Any mismatch fails the build.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

export function decodePbrEntry(entry, b64Text) {
  const compact = String(b64Text).replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact) || compact.length % 4 !== 0)
    throw new Error(`Invalid base64 in ${entry.data_file}`);
  const data = Buffer.from(compact, "base64");
  if (data.toString("base64") !== compact)
    throw new Error(`Non-canonical base64 in ${entry.data_file}`);
  if (data.length !== entry.bytes)
    throw new Error(
      `${entry.file}: ${data.length} bytes, manifest says ${entry.bytes}`,
    );
  if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff)
    throw new Error(`${entry.file}: not a JPEG (bad magic)`);
  const sha = createHash("sha256").update(data).digest("hex");
  if (sha !== entry.sha256)
    throw new Error(`${entry.file}: SHA-256 mismatch with manifest`);
  return data;
}

export function jpegDimensions(data) {
  let offset = 2;
  while (offset + 9 < data.length) {
    if (data[offset] !== 0xff) throw new Error("Invalid JPEG marker");
    const marker = data[offset + 1];
    if (marker >= 0xc0 && marker <= 0xc2) {
      return {
        height: data.readUInt16BE(offset + 5),
        width: data.readUInt16BE(offset + 7),
      };
    }
    offset += 2 + data.readUInt16BE(offset + 2);
  }
  throw new Error("JPEG dimensions not found");
}

export async function readPbrManifest(root) {
  const dir = path.join(root, "texture-data", "pbr");
  const manifest = JSON.parse(
    await readFile(path.join(dir, "manifest.json"), "utf8"),
  );
  return { dir, manifest };
}

// Returns [{ entry, data }] with every file fully validated, including
// JPEG dimensions against the manifest.
export async function decodeAllPbrTextures(root) {
  const { dir, manifest } = await readPbrManifest(root);
  const out = [];
  for (const entry of manifest.files) {
    const data = decodePbrEntry(
      entry,
      await readFile(path.join(dir, entry.data_file), "utf8"),
    );
    const dims = jpegDimensions(data);
    if (dims.width !== entry.width || dims.height !== entry.height)
      throw new Error(
        `${entry.file}: ${dims.width}x${dims.height}, manifest says ` +
          `${entry.width}x${entry.height}`,
      );
    out.push({ entry, data });
  }
  return { manifest, files: out };
}
