// 新建独立触控上下文，从零进度连续打通阳光连答，不注入存档或修改战斗规则。
// 在 web 下运行 node verify/local.mjs campaign。WVZ_FAST=1 只加速帧回调。
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const url = process.env.WVZ_URL || 'http://localhost:51527/';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname));

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const p = await browser.newPage({ hasTouch: true, viewport: { width: 1024, height: 768 } });
    const errors = [];
    p.on('pageerror', (error) => errors.push(error.message));
    p.setDefaultTimeout(8000);
    if (process.env.WVZ_FAST === '1') {
      await p.addInitScript(() => {
        const raf = window.requestAnimationFrame.bind(window);
        const start = performance.now();
        window.requestAnimationFrame = (fn) => raf((now) => fn(start + (now - start) * 4));
      });
    }
    const ctl = (id) => p.locator('[data-do="' + id + '"]');
    const tap = (id) => ctl(id).tap();
    const text = (selector) => p.locator(selector).innerText();
    const wallet = async () => Number(await text('.wallet'));
    await p.goto(url);
    await tap('map');
    assert.match(await text('.score'), /^\s*0\s*\/\s*27/);
    assert.equal(await p.locator('.pin.locked').count(), 8);
    await tap('level0');
    await tap('sun');

    let total = 0,
      stars = 0;
    for (let i = 0; i < 9; i++) {
      await p.locator('.prep [data-do=sun][aria-pressed=true]').waitFor();
      const pool = (await p.locator('.words>div').allInnerTexts()).map((s) =>
        s.trim().split(/\s+/),
      );
      assert.equal(pool.length, 6);
      // 直接读取关卡侦察栏里的来敌顺序，跨波去重，先在每路左边布置一株。
      const lanes = new Set();
      for (const line of await p.locator('.scout div').allTextContents()) {
        const found = line.match(/来敌顺序\s*([\d、]+)\s*路/);
        if (found) for (const n of found[1].split('、')) lanes.add(Number(n) - 1);
      }
      const rows = lanes.size;
      assert.equal(rows, i < 2 ? 3 : i < 6 ? 4 : 5);
      const slots = [];
      for (const col of [0, 1]) for (const row of lanes) slots.push([row, col]);
      if (i === 8) slots.push([2, 2]);
      await tap('play');
      const box = await p.locator('canvas').boundingBox();
      async function deploy() {
        let before = await wallet();
        while (slots.length && before >= 50) {
          const [r, c] = slots.shift();
          await tap('sprout');
          await p.touchscreen.tap(
            box.x + (box.width * (164 + 92 * (c + 0.5))) / 1120,
            box.y + (box.height * (r + 0.5)) / rows,
          );
          assert.equal(await wallet(), (before -= 50), '每次种植扣 50 阳光');
        }
      }
      await deploy();
      await tap('start');
      let answered = 0;
      while (slots.length || answered < 6) {
        const label = await text('.sun-prompt h2');
        const pair = pool.find((w) => w.includes(label));
        assert.ok(pair, '题干必须来自本局预览词 ' + label);
        const options = (await p.locator('.sun-options button').allTextContents()).map((v) =>
          v.slice(1).trim(),
        );
        assert.equal(new Set(options).size, 4);
        const right = options.indexOf(pair.find((v) => v !== label));
        assert.ok(right >= 0);
        await tap('opt' + right);
        await p.waitForFunction((old) => {
          const current = document.querySelector('.sun-prompt h2')?.innerText;
          return current && old !== current;
        }, label);
        assert.equal(await p.locator('.sun-feedback.miss').count(), 0);
        answered++;
        await deploy();
      }
      if ((await ctl('speed').innerText()) === '1×') await tap('speed');
      await p.locator('.sun-results').waitFor({ timeout: 60000 });
      const report = await text('.results p');
      assert.match(await text('.results h2'), i === 8 ? /九关全通/ : /守住/);
      assert.ok(report.includes('独立答对 ' + answered + ' / ' + answered + ' 题'), report);
      assert.match(report, /首答正确\s*6\s*\/\s*6\s*词/);
      const earned = await p.locator('.results .stars .lit').count();
      assert.equal(earned, 3, report);
      total += answered;
      stars += earned;
      console.log('L' + (i + 1), report.replace(/\s+/g, ' '), earned + ' 星');
      if (i < 8) await tap('next');
    }
    await tap('map');
    assert.equal(stars, 27);
    assert.equal(await p.locator('.pin .stars .lit').count(), 27);
    assert.match(await text('.score'), /27\s*\/\s*27/);
    await tap('back');
    await p.reload();
    assert.match(await text('.score'), /27\s*\/\s*27/);
    await tap('parent');
    const parent = (await p.locator('.stats div').allInnerTexts()).join(' ');
    assert.ok(parent.includes(total + ' / ' + total), parent);
    assert.deepEqual(errors, []);
    console.log(
      '阳光连答新档触屏模拟九关全通，独立答对',
      total,
      '题，',
      stars,
      '星，刷新及家长摘要核对通过。',
    );
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
