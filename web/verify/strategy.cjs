// 新建无痕上下文，只用合成 v1 解锁关卡。所有种植、移栽、融合、重试均走页面交互。
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const url = process.env.WVZ_URL || 'http://localhost:51527/';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname));

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    context.on('weberror', (e) => errors.push(e.error().message));
    await context.addInitScript(() => {
      if (!location.protocol.startsWith('http')) return;
      const levels = {};
      for (let i = 1; i <= 8; i++) levels['L' + i] = { best: 1, wins: 1, plays: 1 };
      localStorage.setItem(
        'wvz-web-v1',
        JSON.stringify({
          version: 1,
          levels,
          records: {},
          history: [],
          importedBank: null,
          pendingPractice: null,
        }),
      );
      // 只加速绘制回调时间，战场仍由页面按每步最多 1/60 秒推进。
      const raf = window.requestAnimationFrame.bind(window);
      const start = performance.now();
      window.requestAnimationFrame = (fn) => raf((now) => fn(start + (now - start) * 5));
    });
    const p = await context.newPage();
    p.setDefaultTimeout(10000);
    const control = (id) => p.locator('[data-do="' + id + '"]');
    const act = (id) => control(id).click();
    const text = (selector) => p.locator(selector).innerText();
    const wallet = async () => Number(await text('.wallet'));
    async function shot(name) {
      if (!process.env.WVZ_SHOTS) return;
      await p.screenshot({ path: path.join(process.env.WVZ_SHOTS, 'strategy-' + name + '.png') });
    }
    async function cell(row, col, rows) {
      const canvas = p.locator('canvas');
      const box = await canvas.boundingBox();
      assert.ok(box);
      await canvas.click({
        position: {
          x: (box.width * (164 + 92 * (col + 0.5))) / 1120,
          y: (box.height * (row + 0.5)) / rows,
        },
      });
    }
    async function plant(kind, row, col, rows) {
      const before = await wallet();
      const cost = Number(await control(kind).locator('b').innerText());
      assert.ok(cost > 0 && before >= cost);
      await act(kind);
      assert.ok(await control(kind).evaluate((el) => el.classList.contains('active')));
      await cell(row, col, rows);
      assert.equal(await wallet(), before - cost, '实际落点应扣除一张卡的阳光');
      assert.equal(await p.locator('.seed.active').count(), 0);
    }

    await p.goto(url);
    await act('map');
    for (const [n, boss] of [
      [3, '印章王'],
      [9, '图册王'],
      [6, '装订王'],
    ]) {
      await act('level' + (n - 1));
      const scout = await text('.scout summary');
      assert.match(scout, /首领/);
      assert.ok(scout.includes(boss), '第 ' + n + ' 关缺少' + boss);
      assert.ok(await p.locator('.scout summary').isVisible());
      await p.locator('.scout summary').click();
      assert.equal(await p.locator('.scout > div:visible').count(), 4);
      assert.match(await text('.scout'), /来敌顺序.*路/);
      await p.locator('.scout summary').click();
      assert.match(await text('.growth'), /开局阳光\s*\+0/);
      await shot('boss-' + n);
      if (n !== 6) await act('back');
    }
    await act('sun');
    await act('play');
    const initial = await wallet();
    for (const [a, b, name] of [
      ['sprout', 'slow', '霜芽'],
      ['wall', 'bloom', '金甲豆'],
    ]) {
      await plant(a, 0, 0, 4);
      const afterFirst = await wallet();
      await plant(b, 0, 1, 4);
      const afterBoth = await wallet();
      assert.equal(await p.locator('.blend.ready').count(), 1);
      await act('fusion');
      await cell(0, 1, 4);
      assert.ok((await text('.overlay')).includes(name));
      await shot('recipe-' + a);
      await p.locator('.overlay [data-do^="pair-"]').click();
      assert.equal(await p.locator('.blend.ready').count(), 0);
      assert.equal(await wallet(), afterBoth);
      await act('undo');
      assert.equal(await p.locator('.blend.ready').count(), 1, '撤销融合应恢复两株相邻植物');
      assert.equal(await wallet(), afterBoth);
      await act('undo');
      assert.equal(await wallet(), afterFirst);
      await act('undo');
      assert.equal(await wallet(), initial);
      assert.equal(await control('undo').count(), 0);
    }

    await plant('sprout', 0, 0, 4);
    const beforeMove = await wallet();
    await act('start');
    await cell(0, 0, 4);
    assert.match(await text('.dock .tip'), /移栽第\s*1\s*路/);
    await cell(3, 1, 4);
    assert.equal(await wallet(), beforeMove);
    await cell(3, 1, 4);
    assert.doesNotMatch(await text('.dock .tip'), /移栽第/);
    assert.match(await text('#toast'), /攻击芽/, '目标格应有攻击芽，同一波不可再移栽');
    await plant('sprout', 0, 0, 4); // 原格已空，可以重新种植。
    await act('pause');
    await act('exit');
    console.log('第 3、6、9 关首领预告、两种融合及逐步撤销、战斗内单次移栽通过');

    // 第二关只守前两路，让第三路用完飞机后再次遭突破。
    await act('level1');
    const preview = await p.locator('.words > div').allInnerTexts();
    assert.equal(preview.length, 6);
    await act('sun');
    await act('play');
    await plant('sprout', 0, 0, 3);
    await plant('sprout', 1, 0, 3);
    await act('speed');
    await act('start');
    await p.locator('.results').waitFor({ timeout: 60000 });
    const advice = await text('.defeat-tip');
    assert.match(advice, /第\s*\d+\s*波.*第\s*3\s*路/);
    assert.match(advice, /攻击芽/);
    assert.equal(await p.locator('.results .lit').count(), 0);
    await shot('breach');
    await act('retry');
    assert.deepEqual(await p.locator('.words > div').allInnerTexts(), preview);
    assert.equal(await control('sun').getAttribute('aria-pressed'), 'true');
    await act('play');
    await plant('sprout', 2, 0, 3);
    await act('start');
    await p.locator('.sun-options button').first().waitFor();
    await shot('retry');
    assert.deepEqual(errors, []);
    console.log('失败建议与同组重试补防通过。' + advice);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
