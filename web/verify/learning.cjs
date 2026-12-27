// 在隔离 Chrome 页面中打通首关，清场后完成补答，再用模拟日期检查复习资格。
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const url = process.env.WVZ_URL || 'http://localhost:51527/';
async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(8000);
    const act = (id) => p.locator('[data-do="' + id + '"]').click();
    const shot = async (name) => {
      if (process.env.WVZ_SHOTS) {
        await p.waitForTimeout(300);
        await p.screenshot({
          path: require('node:path').join(process.env.WVZ_SHOTS, name + '.png'),
        });
      }
    };
    await p.clock.setFixedTime(new Date(2026, 0, 1, 12));
    await p.goto(url);
    await act('map');
    await shot('map');
    await act('level0');
    const words = (await p.locator('.words > div').allInnerTexts()).map((s) =>
      s.trim().split(/\s+/),
    );
    function other(label) {
      const pair = words.find((w) => w.includes(label));
      assert.ok(pair, label);
      return pair.find((w) => w !== label);
    }
    await act('sun');
    await act('play');
    async function plant(row) {
      await act('sprout');
      const b = await p.locator('canvas').boundingBox();
      await p.mouse.click(b.x + (210 * b.width) / 1120, b.y + ((row + 0.5) * b.height) / 3);
    }
    await plant(1);
    await plant(0);
    await act('speed');
    await act('start');
    for (let i = 0; i < 4; i++) {
      const label = await p.locator('.sun-prompt h2').innerText();
      const opts = await p.locator('.sun-options button').allTextContents();
      await act('opt' + opts.findIndex((x) => x.slice(1).trim() === other(label)));
      await p.waitForFunction(
        (s) => document.querySelector('.sun-prompt h2')?.innerText !== s,
        label,
      );
      if (i === 1) await plant(2);
    }
    await act('hint');
    await p.locator('.results').waitFor({ timeout: 60000 });
    assert.equal(await p.locator('.results .lit').count(), 2);
    assert.equal(await p.locator('.results .recap:visible > div').count(), 6);
    await act('makeup');
    await act('back');
    await act('makeup');
    for (let i = 0; i < 2; i++) {
      const label = await p.locator('.quiz h1').innerText();
      const opts = await p.locator('.options button').allTextContents();
      await p.waitForTimeout(240);
      const id = 'opt' + opts.findIndex((x) => x.slice(1).trim() === other(label));
      await p.locator('[data-do=' + id + ']').evaluate((b) => {
        b.click();
        b.click();
      });
      await p.locator('.feedback.good').waitFor();
      await p.waitForTimeout(350);
      await act('next');
    }
    await p.locator('.results').waitFor();
    await shot('sun-finish');
    assert.equal(await p.locator('.results .lit').count(), 3);
    assert.equal(await p.locator('[data-do=makeup]').count(), 0);
    assert.match(await p.locator('.results p').innerText(), /答题赚了\s*100\s+首答正确 5/);
    await act('map');
    await act('back');
    await act('parent');
    await shot('weekly');
    await act('backup');
    const file = p.waitForEvent('download');
    await act('save');
    const backup = JSON.parse(await fs.readFile(await (await file).path(), 'utf8'));
    assert.deepEqual(backup.levels.L1, { best: 3, wins: 1, plays: 1 });
    assert.equal(backup.history.length, 6);
    assert.deepEqual(
      backup.history.map((h) => h.mode),
      ['sun', 'sun', 'sun', 'sun', 'makeup', 'makeup'],
    );
    assert.equal(backup.history[4].final, 'hinted');
    assert.equal(new Set(backup.history.map((h) => h.session)).size, 1);
    for (const day of [2, 5]) {
      await p.clock.setFixedTime(new Date(2026, 0, day, 12));
      await p.reload();
      await act('review');
      const text = await p.locator('.paper').innerText();
      for (const pair of words) assert.ok(!text.includes(pair[0]));
      await act('due');
      for (let i = 0; i < 6; i++) {
        const label = await p.locator('.quiz h1').innerText();
        const opts = await p.locator('.options button').allTextContents();
        await p.waitForTimeout(240);
        await act('opt' + opts.findIndex((x) => x.slice(1).trim() === other(label)));
        await p.locator('.feedback.good').waitFor();
        await p.waitForTimeout(350);
        await act('next');
      }
      await p.locator('.results').waitFor();
    }
    await p.reload();
    await act('parent');
    const stats = await p.locator('.stats > div').allInnerTexts();
    assert.match(stats[2], /^6\s*新增/);
    assert.match(stats[4], /12 \/ 12/);
    await shot('retests');
    assert.deepEqual(errors, []);
    console.log(
      '首关 4 题清场，保留提示，补答 2 题，加星不加阳光，1 场 6 题。模拟第 2、5 日复测 12/12，6 词稳定掌握。',
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
