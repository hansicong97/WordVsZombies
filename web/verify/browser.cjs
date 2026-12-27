// Run in an isolated Playwright profile against the local build. No save data is seeded.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const url = process.env.WVZ_URL || 'http://localhost:51527/';
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname))
  throw Error('只接受本机地址');

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    if (process.env.WVZ_FAST === '1') {
      await p.addInitScript(() => {
        const raf = window.requestAnimationFrame.bind(window);
        const start = performance.now();
        window.requestAnimationFrame = (fn) => raf((now) => fn(start + (now - start) * 4));
      });
    }
    const errors = [];
    p.on('pageerror', (err) => errors.push(err.message));
    const shot = async (name) => {
      if (!process.env.WVZ_SHOTS) return;
      await p.waitForTimeout(450);
      await p.screenshot({ path: require('node:path').join(process.env.WVZ_SHOTS, name + '.png') });
    };
    await p.goto(url, { waitUntil: 'networkidle' });
    await shot('home');
    const act = async (s) =>
      p
        .locator('[data-do="' + s + '"]')
        .first()
        .click({ timeout: 3500 });

    const wait = async (s) => p.locator(s).first().waitFor({ state: 'visible', timeout: 24000 });
    const txt = async (s) => p.locator(s).first().innerText({ timeout: 3000 });
    const cell = async (r, c, rows = 3) => {
      const box = await p.locator('canvas').boundingBox();
      await p.mouse.click(
        box.x + box.width * ((164 + 92 * (c + 0.5)) / 1120),
        box.y + box.height * ((r + 0.5) / rows),
      );
    };
    const assert = require('node:assert/strict');

    await act('map');
    await shot('map');
    await act('level0');
    for (let i = 0; i < 9; i++) {
      const pool = (await p.locator('.words>div').allInnerTexts()).map((x) => x.split('\n'));
      console.log('Playing', await txt('.paper h2'));
      await act('play');
      if ((await txt('[data-do=speed]')) !== '2×') await act('speed');
      const rows = i < 2 ? 3 : i < 6 ? 4 : 5;
      const lanes = [
        [1],
        [0, 2],
        [0, 3, 1],
        [1, 2, 0, 3],
        [1, 2, 0, 3],
        [0, 3, 1, 2],
        [0, 2, 4, 1, 3],
        [1, 3, 2, 0, 4],
        [2, 0, 4, 1, 3],
      ][i];
      const used = new Set();
      async function deploy(order) {
        for (let c = 0; c < 3; c++)
          for (const r of order) {
            if (used.has(r * 10 + c)) continue;
            if (Number(await txt('.wallet')) < 50) return;
            await act('sprout');
            await cell(r, c, rows);
            used.add(r * 10 + c);
          }
      }
      let n = 0;
      for (let wave = 0; wave < 3; wave++) {
        await wait('[data-do=start],.results');
        if (await p.locator('.results').count()) throw Error('early end at ' + i);
        const order = wave ? Array.from({ length: rows }, (_, r) => r) : lanes;
        await deploy(order);
        if ([3, 6, 8].includes(i) && wave === 2) await shot('level' + (i + 1));
        await act('start');
        if ([3, 6, 8].includes(i) && wave === 2) {
          await p.waitForTimeout(700);
          await shot('level' + (i + 1) + 'action');
        }
        for (let j = 0; j < (wave ? 3 : 2); j++) {
          await wait('.quiz .prompt,.results');
          await p.waitForTimeout(250);
          if (await p.locator('.results').count()) throw Error('lost at ' + i);
          const kind = await txt('.quiz .prompt'),
            label = await txt('.quiz h1');
          const [en, cn] = pool.find((w) => w.includes(label)) || [];
          if (n < 6) assert.equal(en, pool[n][0]);
          n++;
          if (kind.includes('字母')) {
            await p.keyboard.type(en);
            await p.keyboard.press('Enter');
          } else {
            const opts = await p.locator('.options button').allTextContents();
            const expected = kind.includes('选中文') ? cn : en;
            await act('opt' + opts.findIndex((v) => v.slice(1) === expected));
          }
          await wait('.feedback.good');
          await p.waitForTimeout(340);
          await act('next');
          await wait('.lanes');
          const danger = await p.locator('.lanes .green').allTextContents();
          if (!danger.length) await act('resume');
          else
            await p
              .locator('.lanes .green')
              .nth(
                Math.max(
                  0,
                  danger.findIndex((v) => v.includes('危险')),
                ),
              )
              .click();
          if (!wave && j === 1 && i >= 3) await deploy(order);
        }
      }
      await wait('.results');
      console.log(await txt('.results h2'), await txt('.results p'));
      await shot('end' + i);
      assert.ok((await txt('.results h2')).includes(i === 8 ? '全通' : '守住'));
      if (i !== 8) await act('next');
    }
    await act('map');
    await shot('cleared');
    await act('back');
    await act('parent');
    await shot('allsummary');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
