/** Decode a small bundled image, allowing the procedural fallback on slow or failed loads. */
export async function loadPngAsset(url: string, timeoutMs = 2000): Promise<HTMLImageElement | undefined> {
  const image = new Image();
  image.src = url;
  // The request can start while the world is built. Start the deadline once that work yields.
  await Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      image.removeAttribute('src');
      resolve(undefined);
    }, timeoutMs);
    void image.decode().then(() => {
      window.clearTimeout(timer);
      resolve(image);
    }, () => {
      window.clearTimeout(timer);
      resolve(undefined);
    });
  });
}
