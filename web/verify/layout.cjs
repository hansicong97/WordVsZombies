// 验证已通关但仍有未见词时，地图的关卡和补练入口都能点到。
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const url = process.env.WVZ_URL || 'http://localhost:51527/';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname));

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ hasTouch: true });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.addInitScript(() => {
      if (!location.protocol.startsWith('http')) return;
      const levels = {};
      for (let n = 1; n <= 9; n++) levels['L' + n] = { best: 3, wins: 1, plays: 1 };
      localStorage.setItem('wvz-name:default', '测试昵称一二三四五六七八九十');
      localStorage.setItem(
        'wvz-web-v1',
        JSON.stringify({ version: 1, levels, records: {}, history: [] }),
      );
    });
    const act = (id) => page.locator('[data-do="' + id + '"]').tap();
    await page.goto(url);
    for (const [width, height] of [
      [390, 844],
      [667, 375],
      [812, 375],
      [768, 1024],
      [1024, 768],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width, height });
      async function check(name) {
        await page.evaluate(
          async () =>
            await Promise.all(
              document
                .getAnimations()
                .filter((a) => a.effect.getTiming().iterations === 1)
                .map((a) => a.finished.catch(() => {})),
            ),
        );
        if (process.env.WVZ_SHOTS)
          await page.screenshot({
            path: path.join(process.env.WVZ_SHOTS, 'menu-' + width + '-' + name + '.png'),
          });
        const issues = await page.evaluate(() => {
          const bad = [];
          for (const el of document.querySelectorAll('button:not([disabled])')) {
            const r = el.getBoundingClientRect();
            if (!r.width) continue;
            if (
              !el.closest('.paper') &&
              !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            )
              bad.push('遮挡 ' + el.dataset.do);
            if (r.left < -1 || r.right > innerWidth + 1) bad.push('横向超出 ' + el.dataset.do);
          }
          const paper = document.querySelector('.paper');
          if (paper && paper.scrollWidth > paper.clientWidth + 2)
            bad.push('内容溢出 ' + paper.scrollWidth + '/' + paper.clientWidth);
          return bad;
        });
        if (issues.length) errors.push({ width, name, issues });
      }
      await check('home');
      await act('settings');
      await check('settings');
      await act('profiles');
      await check('students');
      await act('back');
      await act('home');
      await act('map');
      assert.equal(await page.locator('.catch-up').count(), 3);
      await check('map');
      await act('chapter2');
      await act('back');
      await act('level8');
      await check('prep');
      await page.locator('[data-do=play]').tap({ trial: true });
      await act('back');
      await act('back');
      await act('packs');
      await check('packs');
      await act('back');
      await act('parent');
      await check('parent');
      await act('back');
      console.log('已检查', width, height);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
