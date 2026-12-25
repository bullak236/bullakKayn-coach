import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const ROOT_DIR = process.cwd();
const SOURCE_SVG = path.join(ROOT_DIR, 'assets', 'bullakkayn-icon.svg');
const SIZES = [16, 32, 48, 64, 128, 192, 256, 512];
const ICO_SIZES = [16, 32, 48, 64, 128, 256];

function parsePreviewArg(argv) {
  const idx = argv.indexOf('--preview');
  if (idx === -1) return null;
  return argv[idx + 1] ? path.resolve(argv[idx + 1]) : null;
}

/**
 * Packs PNG buffers into a standard Windows multi-resolution .ico file.
 * Per ICO spec, 256px width/height must be encoded as byte 0.
 */
function buildIcoBuffer(entries) {
  const headerSize = 6;
  const dirEntrySize = 16;
  const dirSize = entries.length * dirEntrySize;

  let offset = headerSize + dirSize;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = ICO
  header.writeUInt16LE(entries.length, 4); // count

  const dirBuffers = [];
  const dataBuffers = [];

  for (const { size, png } of entries) {
    const entry = Buffer.alloc(dirEntrySize);
    const dim = size >= 256 ? 0 : size;
    entry.writeUInt8(dim, 0); // width
    entry.writeUInt8(dim, 1); // height
    entry.writeUInt8(0, 2); // color palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8); // image size
    entry.writeUInt32LE(offset, 12); // image offset
    dirBuffers.push(entry);
    dataBuffers.push(png);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirBuffers, ...dataBuffers]);
}

async function launchBrowser() {
  const candidates = [
    { label: 'Playwright Chromium', options: { headless: true } },
    { label: 'Microsoft Edge', options: { headless: true, channel: 'msedge' } },
    { label: 'Google Chrome', options: { headless: true, channel: 'chrome' } },
  ];

  let lastError;
  for (const candidate of candidates) {
    try {
      return await chromium.launch(candidate.options);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

async function main() {
  const previewPath = parsePreviewArg(process.argv.slice(2));
  const svgContent = await fs.readFile(SOURCE_SVG, 'utf8');

  const browser = await launchBrowser();
  const pngBySize = new Map();

  try {
    const context = await browser.newContext({
      viewport: { width: 512, height: 512 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    for (const size of SIZES) {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(
        `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${size}px; height: ${size}px; background: transparent; overflow: hidden; }
      svg { width: ${size}px; height: ${size}px; display: block; }
    </style>
  </head>
  <body>${svgContent}</body>
</html>`,
        { waitUntil: 'load' }
      );
      const buffer = await page.screenshot({
        type: 'png',
        omitBackground: true,
        clip: { x: 0, y: 0, width: size, height: size },
      });
      pngBySize.set(size, buffer);
    }

    if (previewPath) {
      const dataUrl = (size) => `data:image/png;base64,${pngBySize.get(size).toString('base64')}`;
      await page.setViewportSize({ width: 820, height: 420 });
      await page.setContent(
        `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body {
        width: 820px; height: 420px;
        font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
        display: grid; grid-template-columns: 1fr 1fr;
      }
      .panel {
        padding: 24px;
        display: flex; flex-direction: column; align-items: center; justify-content: space-between;
      }
      .dark { background: #0B0F17; color: #E2E8F0; }
      .light { background: #E2E8F0; color: #0F172A; }
      .label { font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.75; }
      .row { display: flex; align-items: flex-end; gap: 28px; }
      .item { display: flex; flex-direction: column; align-items: center; gap: 8px; }
      .size-tag { font-size: 12px; font-variant-numeric: tabular-nums; opacity: 0.8; }
      .hero { margin-top: 8px; }
    </style>
  </head>
  <body>
    <div class="panel dark">
      <div class="label">Dark Background (#0B0F17)</div>
      <div class="item hero">
        <img src="${dataUrl(256)}" width="256" height="256" alt="256px dark" />
        <span class="size-tag">256 × 256</span>
      </div>
      <div class="row">
        <div class="item">
          <img src="${dataUrl(48)}" width="48" height="48" alt="48px dark" />
          <span class="size-tag">48px</span>
        </div>
        <div class="item">
          <img src="${dataUrl(32)}" width="32" height="32" alt="32px dark" />
          <span class="size-tag">32px</span>
        </div>
        <div class="item">
          <img src="${dataUrl(16)}" width="16" height="16" alt="16px dark" />
          <span class="size-tag">16px</span>
        </div>
      </div>
    </div>
    <div class="panel light">
      <div class="label">Light Background (#E2E8F0)</div>
      <div class="item hero">
        <img src="${dataUrl(256)}" width="256" height="256" alt="256px light" />
        <span class="size-tag">256 × 256</span>
      </div>
      <div class="row">
        <div class="item">
          <img src="${dataUrl(48)}" width="48" height="48" alt="48px light" />
          <span class="size-tag">48px</span>
        </div>
        <div class="item">
          <img src="${dataUrl(32)}" width="32" height="32" alt="32px light" />
          <span class="size-tag">32px</span>
        </div>
        <div class="item">
          <img src="${dataUrl(16)}" width="16" height="16" alt="16px light" />
          <span class="size-tag">16px</span>
        </div>
      </div>
    </div>
  </body>
</html>`,
        { waitUntil: 'load' }
      );
      await fs.mkdir(path.dirname(previewPath), { recursive: true });
      await page.screenshot({ type: 'png', path: previewPath });
    }
  } finally {
    await browser.close();
  }

  const icoBuffer = buildIcoBuffer(
    ICO_SIZES.map((size) => ({ size, png: pngBySize.get(size) }))
  );

  const outputs = [
    { filePath: path.join(ROOT_DIR, 'public', 'bullakkayn.ico'), data: icoBuffer },
    { filePath: path.join(ROOT_DIR, 'src', 'app', 'favicon.ico'), data: icoBuffer },
    { filePath: path.join(ROOT_DIR, 'src', 'app', 'icon.svg'), data: svgContent },
    { filePath: path.join(ROOT_DIR, 'public', 'icon-192.png'), data: pngBySize.get(192) },
    { filePath: path.join(ROOT_DIR, 'public', 'icon-512.png'), data: pngBySize.get(512) },
  ];

  for (const out of outputs) {
    await fs.mkdir(path.dirname(out.filePath), { recursive: true });
    await fs.writeFile(out.filePath, out.data);
    const stat = await fs.stat(out.filePath);
    console.log(`Generated ${path.relative(ROOT_DIR, out.filePath)} (${stat.size} bytes)`);
  }

  if (previewPath) {
    const stat = await fs.stat(previewPath);
    console.log(`Generated preview ${previewPath} (${stat.size} bytes)`);
  }
}

main().catch((err) => {
  console.error('Failed to build icons:', err);
  process.exit(1);
});
