/**
 * Stand-in for a bundled image (`require('…/x.webp')`). Metro turns those into
 * a numeric asset id; under Jest there is no asset registry, so every image is
 * the same placeholder id. Tests only check which images are registered.
 */
const ASSET_ID = 1;
export default ASSET_ID;
