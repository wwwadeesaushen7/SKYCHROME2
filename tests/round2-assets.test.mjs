import test from "node:test";
import assert from "node:assert/strict";
globalThis.window ??= globalThis;
const images = [];
globalThis.Image = class {
  constructor() { images.push(this); }
};
const { photographicTerrain, photographicBlend } = await import("../src/visual-assets.js");

test("photographic blend follows active map, not first or Space caller", async () => {
  photographicTerrain("azure");
  photographicTerrain("glacier");
  for (const image of images) {
    if (/grass|sand/.test(image.src)) image.onerror();
    else image.onload();
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(photographicBlend.value, 1); // glacier set is complete
  photographicTerrain("caldera", false); // Space rocks borrow only
  assert.equal(photographicBlend.value, 1);
});
