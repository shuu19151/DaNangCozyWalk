// Dev switch: open the game with `?nobuildings` to build the world without any buildings
// (roads, props, sea and terrain stay). Read once at load; reload the page to change it.
export const BUILDINGS_ENABLED =
  typeof location === 'undefined' || !new URLSearchParams(location.search).has('nobuildings');
