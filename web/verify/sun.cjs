// Run against localhost:51527 in a fresh profile. No progress is seeded or shared.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const url = process.env.WVZ_URL || 'http://localhost:51527/';
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname))
  throw Error('只接受本机地址');

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on('pageerror', (error) => errors.push(error.message));
    const action = (id) => p.locator(`[data-do="${id}"]`).click();
    const mode = (id) => p.locator(`.prep [data-do="${id}"][aria-pressed=true]`).waitFor();
    const words = () => p.locator('.words > div').allInnerTexts();
    const wallet = async () => Number(await p.locator('.wallet').innerText());
    const plant = async (row, col, keyboard = false) => {
      const before = await wallet();
      if (keyboard) await p.keyboard.press('q');
      else await action('sprout');
      const box = await p.locator('canvas').boundingBox();
      await p.mouse.click(
        box.x + box.width * ((164 + 92 * (col + 0.5)) / 1120),
        box.y + box.height * ((row + 0.5) / 3),
      );
      assert.equal(await wallet(), before - 50, '攻击芽应扣 50 阳光');
    };

    await p.goto(url);
    await action('map');
    await action('level0');
    await mode('classic');
    await action('sun');
    await action('change');
    await mode('sun');
    const preview = await words();
    await p.reload();
    await mode('sun');
    assert.deepEqual(await words(), preview);
    const pool = preview.map((line) => line.trim().split(/\s+/));
    await action('play');
    await plant(1, 0);
    await action('start');

    const prompt = p.locator('.sun-quiz h2');
    const options = p.locator('.sun-options button');
    const first = await prompt.innerText();
    const initial = await wallet();
    await action('pause');
    await p.keyboard.press('1');
    assert.equal(await p.locator('.sun-options .right').count(), 0, '暂停时不应提交答案');
    await action('resume');
    assert.equal(await prompt.innerText(), first);
    assert.equal(await wallet(), initial);

    let earned = 0;
    const seen = new Set();
    async function answer(kind) {
      const before = await wallet();
      const label = await prompt.innerText();
      const pair = pool.find((w) => w.includes(label));
      assert.ok(pair, '题干应来自预览词 ' + label);
      const choices = (await options.allTextContents()).map((x) => x.slice(1).trim());
      assert.equal(new Set(choices).size, 4);
      const right = choices.indexOf(pair.find((v) => v !== label));
      assert.ok(right >= 0, '应能找到正确选项');
      const displayed = Number(await p.locator('.sun-prompt span b').innerText());
      assert.ok([10, 25].includes(displayed), '题面显示本题实际收益');
      if (!seen.has(pair)) assert.equal(displayed, 25, '初次独立答对可得 25 阳光');
      seen.add(pair);
      if (kind === 'hint') {
        await action('hint');
        assert.equal(await p.locator('.sun-options button:disabled').count(), 2);
        assert.ok(await options.nth(right).isEnabled());
      }
      if (kind === 'reveal') await action('reveal');
      else if (kind === 'key') await p.keyboard.press(String(right + 1));
      else await options.nth(kind === 'wrong' ? (right + 1) % 4 : right).click();
      await p.waitForFunction((old) => {
        const next = document.querySelector('.sun-quiz h2')?.innerText;
        return next && next !== old;
      }, label);
      const gain =
        kind === 'hint'
          ? 10
          : ['wrong', 'reveal'].includes(kind)
            ? 0
            : Number(await p.locator('.sun-feedback b').innerText());
      if (kind === 'click' || kind === 'key') {
        // 选项读出到点击时可能恰好越过同词间隔，奖励只可恢复，不会降低。
        assert.ok(gain === displayed || (displayed === 10 && gain === 25));
      }
      earned += gain;
      assert.equal(await wallet(), before + gain, kind + ' 阳光结算');
    }

    // 两排攻击芽，随后停止答题，验证未答的题目不会挡住清波和结算。
    await plant(0, 0, true);
    let correct = 0;
    for (let i = 0; i < 9 || earned < 200; i++) {
      await answer(i % 2 ? 'click' : 'key');
      correct++;
      if (i === 1) await plant(2, 0);
      if (i === 3) await plant(1, 1);
      if (i === 5) await plant(0, 1);
      if (i === 5) assert.equal(seen.size, 6, '前六题应覆盖全部预览词');
    }
    await plant(2, 1);
    await answer('hint');
    await answer('wrong');
    await answer('reveal');
    assert.equal(await wallet(), earned - 200);
    await action('speed');
    for (const wave of [2, 3]) {
      await p
        .locator('.progress')
        .filter({ hasText: new RegExp(`第\\s*${wave}\\s*/\\s*3\\s*波`) })
        .waitFor({ timeout: 30000 });
      assert.equal(await wallet(), earned - 200, '阳光连答无额外清波补给');
      assert.equal(await p.locator('.overlay:visible, [data-do=start]').count(), 0);
    }
    await p.locator('.results').waitFor({ timeout: 30000 });
    assert.match(await p.locator('.results h2').innerText(), /守住/);
    const summary = await p.locator('.results p').innerText();
    assert.ok(summary.includes('独立答对 ' + correct + ' / ' + (correct + 3) + ' 题'));
    assert.match(summary, /首答正确\s*6\s*\/\s*6\s*词/);
    assert.ok(summary.replace(/\s/g, '').includes('答题赚了' + earned));
    await action('wrong');
    await p.locator('.practice .quiz').waitFor();
    await action('back');
    await action('next');
    await mode('sun');

    await action('classic');
    await mode('classic');
    await action('play');
    await plant(0, 0);
    await plant(2, 0);
    await action('start');
    assert.equal(await p.locator('[data-do=speed]').innerText(), '2×');
    await p.locator('.overlay .quiz .prompt').waitFor({ timeout: 12000 });
    assert.equal(await p.locator('.sun-quiz:visible').count(), 0);
    assert.deepEqual(errors, []);
    console.log(summary, '下一关切回经典支援正常');
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
