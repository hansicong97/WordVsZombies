// 从源码临时构建两份可区分的版本，在本机子路径验证安装、离线重开及原地更新。
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { mkdtempSync, readFileSync, readdirSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { tmpdir } = require('node:os');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

async function fixture(version) {
  const { build } = await import('vite');
  const root = resolve(__dirname, '..');
  const outDir = mkdtempSync(join(tmpdir(), 'wvz-offline-'));
  await build({
    root,
    logLevel: 'warn',
    build: { outDir, emptyOutDir: false },
    plugins: [
      {
        name: 'fixture-label',
        transformIndexHtml(html) {
          return html.replace('</head>', '<meta name="fixture" content="' + version + '"></head>');
        },
      },
    ],
  });
  const files = new Map();
  for (const file of readdirSync(outDir, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const path = join(file.parentPath, file.name);
    files.set(path.slice(outDir.length + 1).replaceAll('\\', '/'), readFileSync(path));
  }
  return files;
}

async function main() {
  const first = await fixture('A');
  const next = await fixture('B');
  const mime = {
    js: 'text/javascript',
    css: 'text/css',
    html: 'text/html',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    json: 'application/json',
    webmanifest: 'application/manifest+json',
  };
  let active = first;
  let corrupt = false;
  let disconnected = false;
  const server = createServer((req, res) => {
    if (disconnected) return req.socket.destroy();
    const file = req.url.split('?')[0].replace(/^\/garden\//, '') || 'index.html';
    if (!active.has(file)) return res.writeHead(404).end();
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', mime[file.split('.').pop()] || 'application/octet-stream');
    // 返回状态 200 的错误内容，确保缓存能识别不完整发布和错误回源。
    res.end(corrupt && file === 'course.example.json' ? '{}' : active.get(file));
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/garden/';
    const context = await browser.newContext();
    context.setDefaultTimeout(15000);
    const errors = [];
    context.on('weberror', (error) => errors.push(error.error().message));
    let page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem(
        'wvz-web-v1',
        JSON.stringify({
          version: 1,
          records: {},
          pendingPractice: null,
          importedBank: null,
          levels: { L1: { best: 2, plays: 1, wins: 1 } },
        }),
      );
    });
    const act = (id) => page.locator('[data-do="' + id + '"]').click();
    const marker = () => page.locator('[name=fixture]').getAttribute('content');
    async function offline(value) {
      disconnected = value;
      await context.setOffline(value);
    }
    async function open(version) {
      await page.goto(url);
      await page.locator('.home').waitFor();
      assert.equal(await marker(), version);
      assert.match(await page.locator('.score').innerText(), /2\s*\/\s*27/);
      assert.equal(await page.locator('#temporary').isVisible(), false);
    }
    async function checkFiles(files) {
      const names = [...files.keys()].filter((name) => name !== 'sw.js');
      const missing = await page.evaluate(async (names) => {
        const missing = [];
        for (const name of names) {
          const response = await fetch(name);
          if (!response.ok || !(await response.arrayBuffer()).byteLength) missing.push(name);
        }
        return missing;
      }, names);
      assert.deepEqual(missing, []);
      return names.length;
    }
    await open('A');
    await page.evaluate(() => caches.open('wvz:' + location.origin + '/other/:1').then(() => true));
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    assert.equal(await page.locator('[data-new-version]').count(), 0);
    await offline(true);
    await page.close();
    page = await context.newPage();
    await open('A');
    const count = await checkFiles(first);
    console.log('断开浏览器及服务器后重开，缓存命中 ' + count + ' 个资源，原版成绩保留');

    await offline(false);
    await act('settings');
    await page.locator('[data-offline-action=check]').click();
    await page.locator('[data-offline]').filter({ hasText: '离线版已就绪' }).waitFor();
    active = next;
    corrupt = true;
    await page.locator('[data-offline-action=check]').click();
    await page.locator('[data-offline]').filter({ hasText: '保留原版' }).waitFor();
    await offline(true);
    await open('A');
    await checkFiles(first);
    console.log('损坏的更新包未激活，断网重开仍命中完整 A 版');

    active = first;
    corrupt = false;
    await offline(false);
    await act('settings');
    await page.locator('[data-offline-action=check]').click();
    await page.locator('[data-offline]').filter({ hasText: '离线版已就绪' }).waitFor();
    await act('home');
    await act('map');
    await act('level0');
    await act('play');
    await act('sprout');
    const canvas = page.locator('canvas');
    const bounds = await canvas.boundingBox();
    await canvas.click({ position: { x: (210 / 1120) * bounds.width, y: bounds.height / 2 } });
    await act('start');
    await act('pause');
    active = next;
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.ready).update();
    });
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).waiting);
    assert.equal(await marker(), 'A');
    assert.equal(await page.locator('[data-new-version]').count(), 0);
    await act('exit');
    await act('back');
    await page.setViewportSize({ width: 375, height: 667 });
    await page.locator('[data-new-version]').waitFor();
    const badge = await page.locator('[data-new-version]').boundingBox();
    assert.ok(badge.x > 0 && badge.x + badge.width <= 375);
    await page.locator('[data-new-version]').click();
    const other = await context.newPage();
    await other.goto(url);
    await other.locator('.home').waitFor();
    await page.locator('[data-offline-action=update]').click();
    await page.locator('[data-offline]').filter({ hasText: '关闭其他游戏页' }).waitFor();
    assert.equal(await marker(), 'A');
    await other.close();
    await page.locator('[data-offline-action=update]').click();
    await page.locator('[name=fixture][content=B]').waitFor({ state: 'attached' });
    await page.locator('.home').waitFor();
    await offline(true);
    await open('B');
    await checkFiles(next);
    assert.ok(await page.evaluate(() => caches.has('wvz:' + location.origin + '/other/:1')));
    assert.deepEqual(errors, []);
    console.log('战斗保留 A 版，其他标签阻止强制切换，手动更新 B 版并离线重开通过');
  } finally {
    server.close();
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
