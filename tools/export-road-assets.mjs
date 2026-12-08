// Run from the repository root with Bun.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const check = process.argv.includes('--check');
const output = new URL('../public/assets/road/', import.meta.url);
const server = await createServer({
  server: { host: '127.0.0.1', hmr: false },
});
let browser;
try {
  await server.listen();
  const { port } = server.httpServer.address();
  const origin = `http://127.0.0.1:${port}`;
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
  // Run the canonical scene capture with a full-size mount and without starting the UI.
  await page.route(origin + '/', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<div id="world" style="position:fixed;inset:0"></div>',
  }));
  await page.goto(origin + '/');
  const assets = await page.evaluate(async () => {
    const { GameEngine } = await import('/src/engine/GameEngine.ts');
    const { createProceduralTextures } = await import('/src/engine/textures.ts');
    const { LOCAL_MAP_VIEW } = await import('/src/data/mapProjection.ts');
    const { DEFAULT_REGION_ID } = await import('/src/data/regions/index.ts');
    let rng = 123456;
    Math.random = () => ((rng = (Math.imul(1664525, rng) + 1013904223) >>> 0) / 4294967296);
    const engine = new GameEngine(document.getElementById('world'), DEFAULT_REGION_ID, 'low', {
      onPhaseChange() {},
      onHudUpdate() {},
      onDialogueChange() {},
      onMuteChange() {},
    });
    const textures = createProceduralTextures();
    try {
      const minimap = engine.getBakedMap();
      if (!minimap?.imageUrl.startsWith('data:image/png')) {
        throw new Error('The engine did not capture the local map');
      }
      const { bounds, metresPerPixel, width, height } = LOCAL_MAP_VIEW;
      return {
        'minimap-my-khe.json': JSON.stringify({
          regionId: minimap.regionId, bounds, metresPerPixel, width, height,
        }, null, 2) + '\n',
        'minimap-my-khe.png': minimap.imageUrl,
        'asphalt.png': textures.asphaltGrain.image.toDataURL('image/png'),
        'sidewalk.png': textures.sidewalkPavers.image.toDataURL('image/png'),
        'coastal-road-markings.png': textures.coastalRoadMarkings.image.toDataURL('image/png'),
      };
    } finally {
      textures.dispose();
      engine.dispose();
    }
  });

  for (const [name, data] of Object.entries(assets)) {
    const file = name.endsWith('.json')
      ? new URL('../src/map/minimap-my-khe.json', import.meta.url)
      : new URL(name, output);
    const bytes = data.startsWith('data:image/png;base64,')
      ? Buffer.from(data.split(',')[1], 'base64')
      : Buffer.from(data);
    if (check) assert.ok(bytes.equals(await readFile(file)), `${name} differs from the current export`);
    else await writeFile(file, bytes);
    console.log(`${check ? 'Verified' : 'Exported'} ${name}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
