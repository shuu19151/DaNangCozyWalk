// Chạy từ thư mục gốc repo: node tools/export-sprites.mjs
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const { outputFiles } = await build({
  entryPoints: ['tools/export-sprites-entry.ts'],
  bundle: true,
  format: 'iife',
  write: false,
});

const browser = await chromium.launch();
const page = await browser.newPage();
await page.addScriptTag({ content: outputFiles[0].text });
const result = await page.evaluate(() => window.result);
await browser.close();

const fps = { idle: 2.2, walk: 10, interact: 4.5, swim: 6, float: 1.45 };

for (const [name, { url, clips }] of Object.entries(result)) {
  const dir = `public/assets/sprites/${name}`;
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/default.png`, Buffer.from(url.split(',')[1], 'base64'));

  const animations = Object.fromEntries(
    Object.entries(clips).map(([clip, c]) => [
      clip,
      { start: c.start, frames: c.count, fps: c.fps ?? fps[clip] },
    ]),
  );
  const meta = {
    image: 'default.png',
    frame: { w: 32, h: 48 },
    rows: ['down', 'up', 'left', 'right'],
    animations,
  };
  await writeFile(`${dir}/sprite.json`, JSON.stringify(meta, null, 2));
  console.log('Đã ghi', dir);
}
