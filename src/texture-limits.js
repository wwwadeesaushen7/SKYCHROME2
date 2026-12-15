// Device texture-size limits. Three.js canvas-resizes oversized images,
// but DataTextures are only warned about and uploaded as-is, so 4096
// procedural maps fail on sub-4096 devices. Nothing changes when the
// device maximum is at least the requested size (or is unknown).

let maxTextureSize = 0;

export function setMaxTextureSize(value) {
  if (Number.isFinite(value) && value > 0) maxTextureSize = Math.floor(value);
}

export function clampedTextureSize(requested, max = maxTextureSize) {
  return max > 0 ? Math.min(requested, max) : requested;
}

export function fitDimensions(width, height, max = maxTextureSize) {
  if (!(max > 0) || (width <= max && height <= max)) return { width, height };
  const factor = Math.min(max / width, max / height);
  return {
    width: Math.max(1, Math.floor(width * factor)),
    height: Math.max(1, Math.floor(height * factor)),
  };
}

const srgbToLinear = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
});
const linearToSrgbByte = (c) => {
  const v = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(v * 255)));
};

// Exact area-weighted downsample of a square RGBA byte texture. RGB is
// averaged in linear light when the texture is sRGB; alpha (relief/data)
// is always byte-linear. Returns the same data reference when it fits.
export function fitSquareRGBA(data, size, { srgb = false, max = maxTextureSize } = {}) {
  const target = clampedTextureSize(size, max);
  if (target === size) return { data, size };
  const spans = [];
  for (let i = 0; i < target; i++) {
    const start = (i * size) / target,
      end = ((i + 1) * size) / target,
      span = [];
    for (let j = Math.floor(start); j < Math.ceil(end); j++)
      span.push([j, Math.min(end, j + 1) - Math.max(start, j)]);
    spans.push(span);
  }
  const out = new Uint8Array(target * target * 4);
  const area = (size / target) * (size / target);
  for (let y = 0; y < target; y++)
    for (let x = 0; x < target; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (const [sy, wy] of spans[y])
        for (const [sx, wx] of spans[x]) {
          const o = (sy * size + sx) * 4,
            w = wx * wy;
          if (srgb) {
            r += srgbToLinear[data[o]] * w;
            g += srgbToLinear[data[o + 1]] * w;
            b += srgbToLinear[data[o + 2]] * w;
          } else {
            r += data[o] * w;
            g += data[o + 1] * w;
            b += data[o + 2] * w;
          }
          a += data[o + 3] * w;
        }
      const o = (y * target + x) * 4;
      if (srgb) {
        out[o] = linearToSrgbByte(r / area);
        out[o + 1] = linearToSrgbByte(g / area);
        out[o + 2] = linearToSrgbByte(b / area);
      } else {
        out[o] = Math.round(r / area);
        out[o + 1] = Math.round(g / area);
        out[o + 2] = Math.round(b / area);
      }
      out[o + 3] = Math.round(a / area);
    }
  return { data: out, size: target };
}
