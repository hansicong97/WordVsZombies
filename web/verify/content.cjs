// 仅使用独立的浏览器上下文和合成词包，语音由测试替身提供，不依赖系统音库。
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const url = process.env.WVZ_URL || 'http://localhost:51527/';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname));

const words = (pairs) =>
  pairs.split(' ').map((pair) => {
    const [en, cn] = pair.split('/');
    return { en, cn };
  });
const coast = words(
  'beach/海滩 shell/贝壳 wave/海浪 sand/沙子 crab/螃蟹 tide/潮水 boat/小船 coral/珊瑚',
);
const course = {
  title: '小小自然观察员',
  units: [
    { grade: '三年级', term: '上学期', unit: '林间', words: words('fern/蕨类 moss/苔藓') },
    { grade: '四年级', term: '下学期', unit: '海边', words: coast },
  ],
};
const oldBank = {
  levels: {
    1: words('drum/鼓'),
    2: words('flute/长笛'),
    3: words('train/火车 bus/巴士 van/货车 tram/电车 jet/喷气机 taxi/出租车 ferry/渡轮'),
    4: words('cello/大提琴'),
  },
};

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date(2026, 2, 1, 12));
    await page.addInitScript(() => {
      window.spoken = [];
      window.voiceAvailable = true;
      Object.defineProperty(window, 'SpeechSynthesisUtterance', {
        value: class {
          constructor(text) {
            this.text = text;
          }
        },
      });
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          getVoices: () => [
            { lang: 'en-GB', localService: false },
            { lang: 'zh-CN', localService: true },
            ...(window.voiceAvailable ? [{ lang: 'en-US', localService: true }] : []),
          ],
          speak(u) {
            window.spoken.push({ text: u.text, lang: u.voice?.lang });
            setTimeout(() => u.onend?.(), 20);
          },
          cancel() {},
        },
      });
    });
    const control = (id) => page.locator('[data-do="' + id + '"]');
    const act = (id) => control(id).click();
    const text = (selector) => page.locator(selector).innerText();
    const upload = async (value) => {
      await page.locator('input[type=file]').setInputFiles({
        name: 'study.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(value)),
      });
      await act('ok');
    };
    async function preview() {
      await page.locator('.words > div').first().waitFor();
      const list = await page.locator('.words > div').allInnerTexts();
      assert.equal(new Set(list).size, 6);
      return list.map((s) => s.trim().split(/\s+/).join('/'));
    }
    async function checkCampaign(bank) {
      await act('campaign');
      await act('level0');
      await act('sun');
      const list = await preview();
      for (const pair of list)
        assert.ok(
          bank.some((w) => w.en + '/' + w.cn === pair),
          pair,
        );
      await page.reload();
      assert.deepEqual(await preview(), list);
      assert.equal(await control('sun').getAttribute('aria-pressed'), 'true');
      return list;
    }
    async function choose(answer, selector = '.options button') {
      const options = (await page.locator(selector).allTextContents()).map((v) =>
        v.slice(1).trim(),
      );
      assert.equal(new Set(options).size, 4);
      assert.ok(options.includes(answer), '缺少正确选项 ' + answer);
      await page.waitForTimeout(220);
      await page.locator(selector).nth(options.indexOf(answer)).click();
    }

    await page.goto(url);
    await act('packs');
    await act('import');
    await upload(course);
    const unit = page.locator('.unit-select select');
    assert.match(await unit.innerText(), /四年级.*下学期.*海边/);
    await act('campaign');
    await act('level0');
    const short = await preview();
    assert.ok(short.includes('fern/蕨类') && short.includes('moss/苔藓'));
    assert.match(await text('.prep .row'), /补足 4 词/);
    await act('back');
    await act('source');
    await act('course');
    await unit.selectOption('1');
    const group = await checkCampaign(coast);
    await act('play');
    await act('sprout');
    const canvas = page.locator('canvas');
    const box = await canvas.boundingBox();
    await canvas.click({ position: { x: (box.width * 210) / 1120, y: box.height / 2 } });
    await act('start');
    const label = await text('.sun-prompt h2');
    const task = group.find((s) => s.split('/').includes(label));
    assert.ok(task, '实战题干必须来自本次预览');
    await choose(
      task.split('/').find((s) => s !== label),
      '.sun-options button',
    );
    await page.waitForFunction(
      (old) => document.querySelector('.sun-prompt h2')?.innerText !== old,
      label,
    );
    await act('pause');
    await act('exit');
    await act('back');
    console.log('单元导入、小词包补足、换单元、刷新保持及首关阳光实战通过');

    // 提前离开再刷新，余下任务不可重复算同一个词。
    const practiced = new Set();
    for (const count of [0, 1]) {
      await act('review');
      const progress = await text('.daily');
      assert.ok(progress.includes('海边') && progress.includes(count + ' / 8'));
      await act('daily');
      for (let i = count; i < (count ? 8 : 1); i++) {
        const prompt = await text('.quiz h1');
        const current = coast.find((w) => w.en === prompt || w.cn === prompt);
        assert.ok(current && !practiced.has(current.en), prompt);
        practiced.add(current.en);
        if (await page.locator('.keyboard').count()) {
          await page.waitForTimeout(220);
          await page.keyboard.type(current.en);
          await page.keyboard.press('Enter');
        } else await choose(current.en === prompt ? current.cn : current.en);
        await page.locator('.feedback.good').waitFor();
        await page.waitForTimeout(330);
        await act('next');
      }
      if (!count) await page.reload();
    }
    await act('back');
    assert.match(await text('.daily'), /8 \/ 8.*今日目标已完成/s);
    assert.equal(await control('daily').count(), 0);
    await act('back');
    await page.clock.setFixedTime(new Date(2026, 2, 2, 12));
    await act('review');
    assert.match(await text('.daily'), /0 \/ 8/);
    await act('back');
    console.log('每日练习中断续练、8 个不同词、完成及跨日重置通过');

    await act('packs');
    await act('course');
    assert.equal(await unit.inputValue(), '1');
    await act('listen');
    assert.match(await text('.quiz .prompt'), /听/);
    assert.equal(await page.locator('.options button:disabled').count(), 4);
    await act('listen');
    await page.locator('.options button:enabled').first().waitFor();
    const spoken = await page.evaluate(() => window.spoken);
    assert.equal(spoken.length, 1);
    assert.equal(spoken[0].lang, 'en-US');
    const heard = coast.find((w) => w.en === spoken[0].text);
    assert.ok(heard && !(await text('.quiz h1')).includes(heard.en));
    await choose(heard.cn);
    await page.locator('.feedback.good').waitFor();
    await act('pronounce');
    assert.deepEqual(await page.evaluate(() => window.spoken), [spoken[0], spoken[0]]);
    await page.waitForTimeout(340);
    await act('next');
    await page.evaluate(() => {
      window.voiceAvailable = false;
    });
    await act('listen');
    await page.locator('.options button:enabled').first().waitFor();
    const fallback = await text('.quiz h1');
    const shown = coast.find((w) => w.en === fallback);
    assert.ok(shown && shown.en !== heard.en);
    assert.equal(await page.evaluate(() => window.spoken.length), 2, '不能调用远程或非英语语音');
    await choose(shown.cn);
    await page.locator('.feedback.good').waitFor();
    await act('back');
    await act('import');
    const [file] = await Promise.all([page.waitForEvent('download'), act('save')]);
    const backup = JSON.parse(await fs.readFile(await file.path(), 'utf8'));
    assert.equal(backup.course.title, course.title);
    assert.equal(backup.campaign, 'unit:1');
    assert.equal(backup.history.filter((h) => h.mode === 'daily').length, 8);
    assert.deepEqual(
      backup.history.slice(-2).map((h) => h.type),
      ['listen', 'en2cn'],
    );
    console.log('模拟本机英语、反馈重播、无本机英语降级和备份题型通过');

    await upload(oldBank);
    await act('level2');
    await checkCampaign(oldBank.levels[3]);
    assert.match(await text('.prep .row'), /第 3 级/);
    assert.equal(await page.locator('#temporary').isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('旧四级 JSON 导入、改用第三级冒险、刷新预览通过');
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
