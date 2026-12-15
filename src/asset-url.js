// Runtime assets are resolved from the built module, not the page route.
// The build puts every JS entry/chunk directly in dist/assets/ and public
// files in dist/, so ../ is the deployment root even when the page URL has
// no trailing slash or is served from a nested route. (Bootstrapping the
// game has no client router/nested routes, so no SPA rewrite is wanted:
// a 200 rewrite would break relative bootstrap assets and mask 404s.)
export function assetUrl(path, moduleUrl = import.meta.url) {
  return new URL(`../${path}`, moduleUrl).href;
}
