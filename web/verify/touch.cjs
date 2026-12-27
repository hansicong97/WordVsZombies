// 在独立上下文中使用模拟触控和合成解锁数据。不会启动或读取个人浏览器。
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const assert = require('node:assert/strict');
const url = process.env.WVZ_URL || 'http://localhost:51527/';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname));

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ hasTouch: true, viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.addInitScript(() => {
      if (!location.protocol.startsWith('http') || localStorage.getItem('wvz-web-v1')) return;
      const levels = { L8: { best: 2, wins: 1, plays: 1 } };
      const words = ['a', 'b', 'c', 'd', 'e', 'f'].map((c) => {
        const en = 'w'.repeat(15) + c,
          cn = '八个字的长词义' + c;
        return { en, cn, id: en + ':' + cn };
      });
      const course = {
        title: '长词测试',
        units: [{ grade: '三', term: '上', unit: '测试', words }],
      };
      localStorage.setItem(
        'wvz-web-v1',
        JSON.stringify({
          version: 1,
          levels,
          course,
          campaign: 'unit:0',
          records: {},
          history: [],
          importedBank: null,
          pendingPractice: null,
        }),
      );
    });
    const ctl = (id) => page.locator('[data-do="' + id + '"]');
    const act = (id) => ctl(id).tap();
    const wallet = async () => Number(await page.locator('.wallet').innerText());
    await page.goto(url);
    await act('map');
    await act('level8');
    await act('sun');
    await act('play');
    assert.equal(await ctl('speed').innerText(), '1×');
    await act('speed');
    assert.equal(await ctl('speed').innerText(), '2×');
    await act('speed');
    await page.reload();
    await act('play');
    assert.equal(await ctl('speed').innerText(), '0.75×');
    assert.match(await page.locator('.forecast').innerText(), /3路/);
    const sizes = [
      [390, 844],
      [667, 375],
      [812, 375],
      [1024, 768],
      [768, 1024],
      [1280, 720],
    ];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const before = await wallet();
      await act('sprout');
      assert.match(await ctl('cover').innerText(), /3/);
      await act('cover');
      assert.equal(await wallet(), before - 50);
      await act('undo');
      await act('sprout');
      const b = await page.locator('canvas').boundingBox();
      // 第一列左边界外约一成格宽，触摸应吸附到第一格。
      await page.touchscreen.tap(b.x + (b.width * 154) / 1120, b.y + b.height * 0.5);
      assert.equal(await wallet(), before - 50);
      await act('undo');
    }
    await act('sprout');
    await act('cover');
    await act('start');
    await page.locator('.sun-options button').first().waitFor();
    assert.equal(await page.locator('.long-words').count(), 1);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const layout = await page.evaluate(() => {
        const size = (sel) => document.querySelector(sel).getBoundingClientRect();
        const bad = [];
        for (const el of document.querySelectorAll(
          '.hud button, .tray button, .sun-quiz button, .sun-prompt, .sun-feedback, .forecast',
        )) {
          const r = el.getBoundingClientRect();
          if (!r.width) continue;
          if (
            r.left < -1 ||
            r.top < -1 ||
            r.right > innerWidth + 1 ||
            r.bottom > innerHeight + 1 ||
            el.scrollWidth > el.clientWidth + 2
          )
            bad.push([el.dataset.do || el.className, r.toJSON(), el.scrollWidth, el.clientWidth]);
        }
        return {
          bad,
          hint: size('.sun-tools button').height,
          forecast: parseFloat(getComputedStyle(document.querySelector('.forecast')).fontSize),
          grid: ((size('canvas').width * 92) / 1120).toFixed(1),
        };
      });
      console.log(width, height, layout);
      assert.deepEqual(layout.bad, []);
      assert.ok(layout.hint >= 38 && layout.forecast >= 13);
    }
    await act('hint');
    assert.equal(await page.locator('.sun-options button:disabled').count(), 2);
    await act('reveal');
    await act('pause');
    await act('resume');
    await act('speed');
    assert.equal(await ctl('speed').innerText(), '1×');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
