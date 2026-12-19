#!/usr/bin/env python3
"""SKYCHROME Round 9: generated albedo -> seamless PBR texture sets.

Usage:
  python3 scripts/make-pbr-textures.py <raw-dir> [--out texture-data/pbr]
                                               [--preview <preview-dir>]

Input: four generated 2048x2048 realistic albedo images (grass, rock,
sand, ice). They are NOT seamless and must not be mirrored (visible
duplicated symmetry) or plain-tiled (visible duplicated pictures).

Method, per material:
  1. Seamless by separable offset-crossfade: blend the image with a
     half-size rolled copy of itself. Plateau weights are 1 at the
     edges (where the rolled copy is continuous across the seam), 0 in
     the middle plateau (original untouched), smoothstep in between,
     so ghosting is confined to the transition bands. Done for x, then
     y. Opposite-edge discontinuity is measured before/after.
  2. Colour-normalise the mean toward a game-ready target with
     per-channel gain (iterated against clipping), then mild
     saturation/contrast around the mean. No neon, no crushed blacks.
  3. Derive a real PBR set from the seamless albedo:
       albedo 2048 JPEG q88 (sRGB)
       normal 1024 JPEG q90 4:4:4, OpenGL (+Y) tangent space, from a
              multi-scale wrap-around height field (blurred luminance
              + local contrast), wrap-around Sobel
       ORM    1024 JPEG q90 4:4:4, R=AO/cavity, G=roughness,
              B=height. All filters wrap, so every map is seamless.
  4. Canonical storage is base64 text (*.jpg.b64) + manifest.json so
     the set can travel through text-only source snapshots;
     scripts/build.mjs decodes and SHA-256-validates them into
     dist/textures/pbr/*.jpg at build time.

Only PIL + numpy. Deterministic: same inputs -> same outputs.
"""
import argparse, base64, hashlib, io, json, math, os, sys
import numpy as np
from PIL import Image

RAW_FILES = {
    "grass": "media-generation-create-one-square-seamless-til-0-ad299232-82aa-4b77-863b-c19751cb0ce9.webp",
    "rock": "media-generation-create-one-square-seamless-til-0-d7296ce7-71de-498b-b87c-ab8c5bc30446.webp",
    "sand": "media-generation-create-one-square-seamless-til-0-8077d848-2527-4d95-a0d7-3350b1c2492f.webp",
    "ice": "media-generation-create-one-square-seamless-til-0-e2bcc53d-ed28-416e-bc4b-9582c0955fae.webp",
}

# target_mean: sRGB 0..255 game-ready mean. saturation/contrast: mild
# multipliers around luminance/mean. roughness: base G value (ice is
# brightness-driven instead). normal_derivation: Sobel slope scale at
# 1024. normal_strength: shader perturb scale metadata.
MATERIALS = {
    "grass": dict(target_mean=(84, 114, 50), saturation=1.12, contrast=1.04,
                  roughness=0.92, roughness_var=0.05,
                  normal_derivation=2.4, normal_strength=0.8, ao_strength=0.5),
    "rock": dict(target_mean=(134, 122, 108), saturation=1.05, contrast=1.05,
                 roughness=0.88, roughness_var=0.07,
                 normal_derivation=3.2, normal_strength=1.0, ao_strength=0.6),
    "sand": dict(target_mean=(198, 170, 130), saturation=1.06, contrast=1.03,
                 roughness=0.96, roughness_var=0.03,
                 normal_derivation=1.5, normal_strength=0.55, ao_strength=0.35),
    "ice": dict(target_mean=(180, 204, 220), saturation=1.05, contrast=1.04,
                roughness=None, roughness_var=0.05,  # 0.28 blue ice -> 0.78 snow
                normal_derivation=2.2, normal_strength=0.75, ao_strength=0.45),
}

EDGE_PLATEAU = 0.025   # rolled copy fully wins within 2.5% of an edge
EDGE_ZERO = 0.16       # original fully wins beyond 16% from an edge


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def seamless_axis(img, axis):
    """Blend with half-rolled copy; plateau weights (see module doc)."""
    n = img.shape[axis]
    pos = np.arange(n, dtype=np.float64)
    dist = np.minimum(pos, n - 1 - pos) / n          # 0 at edge, .5 centre
    w = 1.0 - smoothstep(EDGE_PLATEAU, EDGE_ZERO, dist)  # 1 edge -> 0 centre
    shape = [1, 1, 1]
    shape[axis] = n
    w = w.reshape(shape)
    rolled = np.roll(img, n // 2, axis=axis)
    return img * (1.0 - w) + rolled * w


def make_seamless(img):
    return seamless_axis(seamless_axis(img, 1), 0)


def edge_metrics(img):
    """Mean |opposite-edge difference| vs mean |adjacent-pixel diff|."""
    def mad(a, b):
        return float(np.mean(np.abs(a - b)))
    edge = 0.5 * (mad(img[:, 0], img[:, -1]) + mad(img[0, :], img[-1, :]))
    adj = 0.5 * (mad(img[:, 1:], img[:, :-1]) + mad(img[1:, :], img[:-1, :]))
    return {"edge_mad": round(edge, 3), "adjacent_mad": round(adj, 3),
            "ratio": round(edge / max(adj, 1e-9), 3)}


def colour_normalise(img, cfg):
    """Per-channel gain to target mean (iterated vs clipping), then
    mild saturation around luminance and contrast around the mean."""
    target = np.array(cfg["target_mean"], dtype=np.float64) / 255.0
    out = img.copy()
    for _ in range(3):
        gain = target / np.maximum(out.mean(axis=(0, 1)), 1e-6)
        out = np.clip(out * gain, 0.0, 1.0)
    lum = (out @ np.array([0.2126, 0.7152, 0.0722]))[..., None]
    out = np.clip(lum + (out - lum) * cfg["saturation"], 0.0, 1.0)
    mean = out.mean(axis=(0, 1), keepdims=True)
    out = np.clip(mean + (out - mean) * cfg["contrast"], 0.0, 1.0)
    # Final gentle gain so the delivered mean sits on target.
    gain = target / np.maximum(out.mean(axis=(0, 1)), 1e-6)
    return np.clip(out * gain, 0.0, 1.0)


def wrap_blur(field, sigma):
    """Gaussian blur with wrap-around borders via FFT (seamless)."""
    if sigma <= 0:
        return field.copy()
    fy = np.fft.fftfreq(field.shape[0])[:, None]
    fx = np.fft.rfftfreq(field.shape[1])[None, :]
    kernel = np.exp(-2.0 * (np.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))
    return np.fft.irfft2(np.fft.rfft2(field) * kernel, s=field.shape)


def height_field(albedo):
    """Multi-scale height from luminance + local contrast.

    Polarity: bright material (leaf/clover tops, rock faces, sand
    grains, snow) sits high; dark soil, cracks, blue ice sit low.
    """
    lum = albedo @ np.array([0.2126, 0.7152, 0.0722])
    h = (0.50 * wrap_blur(lum, 1.5) + 0.32 * wrap_blur(lum, 6.0)
         + 0.18 * wrap_blur(lum, 20.0))
    h = h + 0.35 * (lum - wrap_blur(lum, 6.0))       # local contrast
    lo, hi = np.percentile(h, [0.5, 99.5])
    return np.clip((h - lo) / max(hi - lo, 1e-9), 0.0, 1.0), lum


def down2(field):
    """Exact 2x2 area downsample (2048 -> 1024)."""
    h, w = field.shape[:2]
    f = field.reshape(h // 2, 2, w // 2, 2, *field.shape[2:])
    return f.mean(axis=(1, 3))


def normal_map(height, strength):
    """OpenGL (+Y) tangent-space normal, wrap-around Sobel.

    Image rows run top->bottom while texture V runs bottom->top, so
    normal.y = +dH/drow (a pixel above a peak tilts toward +V).
    """
    tl = np.roll(np.roll(height, 1, 0), 1, 1)
    tc = np.roll(height, 1, 0)
    tr = np.roll(np.roll(height, 1, 0), -1, 1)
    ml = np.roll(height, 1, 1)
    mr = np.roll(height, -1, 1)
    bl = np.roll(np.roll(height, -1, 0), 1, 1)
    bc = np.roll(height, -1, 0)
    br = np.roll(np.roll(height, -1, 0), -1, 1)
    dx = (tr + 2 * mr + br - tl - 2 * ml - bl) / 8.0
    dy = (bl + 2 * bc + br - tl - 2 * tc - tr) / 8.0
    nx, ny = -dx * strength, dy * strength
    nz = np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx * inv * 0.5 + 0.5,
                     ny * inv * 0.5 + 0.5,
                     nz * inv * 0.5 + 0.5], axis=-1)


def orm_map(height, lum, cfg):
    """R=AO/cavity, G=roughness, B=height (all seamless, wrap filters)."""
    cavity = np.clip((wrap_blur(height, 10.0) - height) * 3.0, 0.0, 1.0)
    crevice = np.clip((wrap_blur(lum, 8.0) - lum) * 2.2, 0.0, 1.0)
    ao = np.clip(1.0 - cfg["ao_strength"] * (0.65 * cavity + 0.35 * crevice),
                 0.35, 1.0)
    if cfg["roughness"] is None:  # ice: smooth blue ice -> rough snow
        rough = 0.28 + 0.50 * smoothstep(0.35, 0.85, lum)
    else:
        rough = np.full_like(height, cfg["roughness"])
    rough = np.clip(rough + (0.5 - height) * cfg["roughness_var"]
                    + (wrap_blur(lum, 14.0) - lum.mean()) * 0.06, 0.05, 1.0)
    return np.stack([ao, rough, height], axis=-1)


def encode_jpeg(img01, quality, subsampling=None):
    arr = np.clip(np.round(img01 * 255.0), 0, 255).astype(np.uint8)
    buf = io.BytesIO()
    kw = dict(format="JPEG", quality=quality, optimize=True)
    if subsampling is not None:
        kw["subsampling"] = subsampling
    Image.fromarray(arr).save(buf, **kw)
    return buf.getvalue()


def decode_jpeg(data):
    return np.asarray(Image.open(io.BytesIO(data)).convert("RGB"),
                      dtype=np.float64) / 255.0


def srgb_to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def process_material(name, raw_path):
    cfg = MATERIALS[name]
    raw = np.asarray(Image.open(raw_path).convert("RGB"),
                     dtype=np.float64) / 255.0
    assert raw.shape == (2048, 2048, 3), (name, raw.shape)
    before = edge_metrics(raw)
    albedo = colour_normalise(make_seamless(raw), cfg)
    height, lum = height_field(albedo)
    height1k, lum1k = down2(height), down2(lum)
    normal = normal_map(height1k, cfg["normal_derivation"])
    orm = orm_map(height1k, lum1k, cfg)
    maps = {
        "albedo": (albedo, encode_jpeg(albedo, 88)),
        "normal": (normal, encode_jpeg(normal, 90, subsampling=0)),
        "orm": (orm, encode_jpeg(orm, 90, subsampling=0)),
    }
    decoded_albedo = decode_jpeg(maps["albedo"][1])
    info = {
        "target_mean_srgb": list(cfg["target_mean"]),
        "saturation": cfg["saturation"], "contrast": cfg["contrast"],
        "mean_srgb": [round(float(v * 255), 2)
                      for v in decoded_albedo.mean(axis=(0, 1))],
        "mean_linear": [round(float(v), 6) for v in
                        srgb_to_linear(decoded_albedo).mean(axis=(0, 1))],
        "roughness_base": cfg["roughness"],
        "roughness_mean": round(float(orm[..., 1].mean()), 4),
        "ao_mean": round(float(orm[..., 0].mean()), 4),
        "normal_strength": cfg["normal_strength"],
        "normal_derivation": cfg["normal_derivation"],
        "edge_before": before,
        "edge_after": edge_metrics(albedo),
        "edge_after_jpeg": edge_metrics(decoded_albedo),
    }
    return maps, info, albedo, normal, orm


# ---- preview: stochastic sampling simulation (same math as shader) ----
def _hash22(ids, seed):
    """Integer hash matching the GLSL skyHash22 (uint32 wraparound)."""
    x = (ids[..., 0].astype(np.uint64) + np.uint64(seed * 1013904223 % 2**32))
    y = (ids[..., 1].astype(np.uint64) + np.uint64(seed * 1664525 % 2**32))
    def mix(n):
        n = (n ^ (n >> np.uint64(13))) * np.uint64(1274126177) % np.uint64(2**32)
        return (n ^ (n >> np.uint64(16))) % np.uint64(2**32)
    a = mix((x * np.uint64(374761393) + y * np.uint64(668265263)) % np.uint64(2**32))
    b = mix((x * np.uint64(2246822519) + y * np.uint64(3266489917)
             + np.uint64(2654435769)) % np.uint64(2**32))
    return np.stack([a, b], axis=-1).astype(np.float64) / 4294967295.0


def _bilinear(img, uv):
    h, w = img.shape[:2]
    x = (uv[..., 0] % 1.0) * w - 0.5
    y = (uv[..., 1] % 1.0) * h - 0.5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    x0m, x1m, y0m, y1m = x0 % w, (x0 + 1) % w, y0 % h, (y0 + 1) % h
    return (img[y0m, x0m] * (1 - fx) * (1 - fy) + img[y0m, x1m] * fx * (1 - fy)
            + img[y1m, x0m] * (1 - fx) * fy + img[y1m, x1m] * fx * fy)


def stochastic_preview(albedo, tiles=6, size=512, seed=7, sharpen=3.0):
    """Heitz-Neyret triangular-grid stochastic sampling, CPU version."""
    lin = srgb_to_linear(albedo)
    mean = lin.mean(axis=(0, 1))
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float64)
    uv = np.stack([xx, yy], axis=-1) / size * tiles
    # axial coords for lattice e1=(1,0), e2=(.5, sqrt(3)/2)
    b = uv[..., 1] / 0.8660254
    a = uv[..., 0] - 0.5 * b
    ia, ib = np.floor(a), np.floor(b)
    fa, fb = a - ia, b - ib
    upper = fa + fb >= 1.0
    verts = [
        (np.where(upper, ia + 1, ia), np.where(upper, ib + 1, ib),
         np.where(upper, fa + fb - 1, 1 - fa - fb)),
        (ia + 1, ib, np.where(upper, 1 - fb, fa)),
        (ia, ib + 1, np.where(upper, 1 - fa, fb)),
    ]
    weights = np.stack([v[2] for v in verts], axis=-1)
    weights = np.maximum(weights, 0.0) ** sharpen
    weights /= weights.sum(axis=-1, keepdims=True)
    out = np.zeros((size, size, 3))
    for i, (va, vb, _) in enumerate(verts):
        ids = np.stack([va, vb], axis=-1)
        rnd = _hash22(ids, seed)
        ang = rnd[..., 0] * 2 * math.pi
        centre = np.stack([va + 0.5 * vb, 0.8660254 * vb], axis=-1)
        d = uv - centre
        cos, sin = np.cos(ang), np.sin(ang)
        rot = np.stack([cos * d[..., 0] - sin * d[..., 1],
                        sin * d[..., 0] + cos * d[..., 1]], axis=-1)
        offset = np.stack([rnd[..., 1], (rnd[..., 1] * 7.13) % 1.0], axis=-1)
        out += _bilinear(lin, rot + offset) * weights[..., i:i + 1]
    restore = 1.0 / np.sqrt(np.maximum((weights ** 2).sum(axis=-1), 1e-6))
    out = mean + (out - mean) * restore[..., None]
    out = np.clip(out, 0.0, 1.0)
    srgb = np.where(out <= 0.0031308, out * 12.92,
                    1.055 * out ** (1 / 2.4) - 0.055)
    return np.clip(srgb, 0, 1)


def plain_preview(albedo, tiles=6, size=512):
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float64)
    uv = np.stack([xx, yy], axis=-1) / size * tiles
    return _bilinear(albedo, uv)


def save_png(img01, path):
    arr = np.clip(np.round(img01 * 255), 0, 255).astype(np.uint8)
    Image.fromarray(arr).save(path)


def make_previews(results, preview_dir):
    os.makedirs(preview_dir, exist_ok=True)
    names = list(MATERIALS)
    # (a) 2x2 tiling contact sheet of processed albedos
    sheet = np.zeros((1024, 1024, 3))
    for i, name in enumerate(names):
        tile = np.asarray(Image.fromarray(
            (results[name][2] * 255).astype(np.uint8)).resize((256, 256)),
            dtype=np.float64) / 255.0
        panel = np.tile(tile, (2, 2, 1))
        sheet[(i // 2) * 512:(i // 2 + 1) * 512,
              (i % 2) * 512:(i % 2 + 1) * 512] = panel
    save_png(sheet, os.path.join(preview_dir, "tiling-2x2-albedo.png"))
    # (b) normal (top) + ORM (bottom) sheet
    sheet = np.zeros((512, 1024, 3))
    for i, name in enumerate(names):
        for row, img in enumerate((results[name][3], results[name][4])):
            small = np.asarray(Image.fromarray(
                (img * 255).astype(np.uint8)).resize((256, 256)),
                dtype=np.float64) / 255.0
            sheet[row * 256:(row + 1) * 256, i * 256:(i + 1) * 256] = small
    save_png(sheet, os.path.join(preview_dir, "normal-orm-sheet.png"))
    # (c) plain tiling vs stochastic, grass + rock, 6x6 tiles
    sheet = np.zeros((1024, 1024, 3))
    for row, name in enumerate(("grass", "rock")):
        sheet[row * 512:(row + 1) * 512, :512] = plain_preview(results[name][2])
        sheet[row * 512:(row + 1) * 512, 512:] = stochastic_preview(
            results[name][2], seed=7 if name == "grass" else 23)
    save_png(sheet, os.path.join(preview_dir, "stochastic-vs-plain.png"))
    # (d) same comparison closer in (3x3 tiles) to judge ghosting
    sheet = np.zeros((1024, 1024, 3))
    for row, name in enumerate(("grass", "rock")):
        sheet[row * 512:(row + 1) * 512, :512] = plain_preview(
            results[name][2], tiles=3)
        sheet[row * 512:(row + 1) * 512, 512:] = stochastic_preview(
            results[name][2], tiles=3, seed=7 if name == "grass" else 23)
    save_png(sheet, os.path.join(preview_dir, "stochastic-closeup.png"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("raw_dir")
    ap.add_argument("--out", default=os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..",
        "texture-data", "pbr"))
    ap.add_argument("--preview", default=None)
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    manifest = {
        "version": 1,
        "generated_for": "SKYCHROME terrain (Round 9, v3.12.0)",
        "provenance": ("Albedos generated as realistic texture images for "
                       "SKYCHROME, then made seamless by offset-crossfade "
                       "(no mirroring), colour-normalised, and processed "
                       "into PBR sets by scripts/make-pbr-textures.py. "
                       "ORM packing: R=AO/cavity, G=roughness, B=height. "
                       "Normal: OpenGL (+Y) tangent space."),
        "seamless": {"method": "separable offset-crossfade, plateau weights",
                     "edge_plateau": EDGE_PLATEAU, "edge_zero": EDGE_ZERO},
        "materials": {},
        "files": [],
    }
    results = {}
    for name in MATERIALS:
        raw_path = os.path.join(args.raw_dir, RAW_FILES[name])
        if not os.path.exists(raw_path):
            raw_path = os.path.join(args.raw_dir, name + ".webp")
        maps, info, albedo, normal, orm = process_material(name, raw_path)
        results[name] = (maps, info, albedo, normal, orm)
        info["raw_file"] = os.path.basename(raw_path)
        manifest["materials"][name] = info
        for map_name, (img, data) in maps.items():
            fname = f"{name}-{map_name}.jpg"
            b64 = base64.b64encode(data).decode()
            wrapped = "\n".join(b64[i:i + 76] for i in range(0, len(b64), 76))
            with open(os.path.join(args.out, fname + ".b64"), "w") as fh:
                fh.write(wrapped + "\n")
            manifest["files"].append({
                "material": name, "map": map_name, "file": fname,
                "data_file": fname + ".b64",
                "width": img.shape[1], "height": img.shape[0],
                "bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
            })
            print(name, map_name, img.shape[1], len(data), "bytes")
        print(name, "mean", info["mean_srgb"], "edge ratio before/after/jpeg",
              info["edge_before"]["ratio"], info["edge_after"]["ratio"],
              info["edge_after_jpeg"]["ratio"])
    with open(os.path.join(args.out, "manifest.json"), "w") as fh:
        json.dump(manifest, fh, indent=2)
        fh.write("\n")
    if args.preview:
        make_previews(results, args.preview)
        print("previews in", args.preview)


if __name__ == "__main__":
    main()
