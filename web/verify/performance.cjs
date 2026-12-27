// 以实际页面事件和 Performance API 计时，不预热缓存或注入解锁状态。
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const assert = require('node:assert/strict');
const url = process.env.WVZ_URL || 'http://localhost:51527/';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname));

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const timings = [];
    for (let i = 0; i < 5; i++) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const p = await context.newPage();
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      const cdp = await context.newCDPSession(p);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 100,
        downloadThroughput: 1250000,
        uploadThroughput: 1250000,
      });
      const act = (id) => p.locator('[data-do="' + id + '"]').click();
      await p.goto(url, { waitUntil: 'load' });
      await p.locator('.home .adventure').waitFor();
      const home = await p.evaluate(() => ({
        time: Math.round(performance.now()),
        resources: performance.getEntriesByType('resource').map((r) => r.name.split('/').pop()),
      }));
      assert.ok(!home.resources.includes('cast.webp'), '首页不应请求战斗图集');
      await act('map');
      await act('level0');
      await act('play');
      // 确认实际图集与场景资源解码完毕，避免以空白画布冒充完成。
      await p.evaluate(async () => {
        const images = ['cast', 'field0', 'items'].map((name) => {
          const image = new Image();
          image.src = './art/' + name + '.webp';
          return image;
        });
        await Promise.all(images.map((image) => image.decode()));
      });
      await act('sprout');
      const canvas = p.locator('canvas');
      const box = await canvas.boundingBox();
      await canvas.click({ position: { x: (box.width * 210) / 1120, y: box.height / 2 } });
      await p.waitForFunction(() => Number(document.querySelector('.wallet')?.innerText) === 50);
      const time = await p.evaluate(() => Math.round(performance.now()));
      assert.deepEqual(errors, []);
      timings.push(time);
      console.log('冷启动', i + 1, '首页', home.time, 'ms，首株', time, 'ms');
      await context.close();
    }
    console.log(
      '5 秒内完成',
      timings.filter((v) => v <= 5000).length + '/5。仅为桌面 Chrome 限速模拟。',
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
