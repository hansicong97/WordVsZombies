// 本机隔离浏览器，默认学生使用合成旧档，不读取个人浏览器配置。
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const url = process.env.WVZ_URL || 'http://localhost:51527/';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname));

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(10000);
    const fixture = JSON.stringify({
      version: 1,
      records: {},
      history: [],
      importedBank: null,
      pendingPractice: null,
      levels: { L1: { best: 3, plays: 2, wins: 1 } },
    });
    await p.addInitScript((seed) => {
      if (!location.protocol.startsWith('http') || localStorage.getItem('wvz-web-v1')) return;
      localStorage.setItem('wvz-web-v1', seed);
      localStorage.setItem('wvz-sound', 'off');
      localStorage.setItem('wvz-mode', 'sun');
    }, fixture);
    const el = (key) => p.locator('[data-do="' + key + '"]');
    const act = (key) => el(key).click();
    const txt = (selector) => p.locator(selector).innerText();
    const nickname = p.locator('[name=nickname]');
    async function save() {
      const [download] = await Promise.all([p.waitForEvent('download'), act('save')]);
      const data = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
      assert.ok(download.suggestedFilename().includes(data.owner.name));
      return data;
    }
    async function home(name, stars, sound) {
      await p.locator('.home').waitFor();
      assert.equal(await el('profiles').innerText(), name);
      assert.equal((await txt('.score')).trim().split('/')[0].trim(), String(stars));
      assert.equal(await el('sound').getAttribute('aria-label'), sound);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await p.goto(url);
    await home('同学 1', 3, '开启音效');
    await act('profiles');
    await nickname.fill('小溪');
    await act('rename');
    assert.match(await txt('.profiles'), /小溪/);
    const old = await save();
    assert.equal(old.levels.L1.best, 3);
    await nickname.fill('小溪');
    await act('add');
    assert.match(await txt('.profiles [role=status]'), /已存在/);
    await nickname.fill('新同学');
    await act('add');
    await home('新同学', 0, '关闭音效');
    await act('map');
    await act('level0');
    assert.equal(await el('classic').getAttribute('aria-pressed'), 'true');
    const preview = await p.locator('.words>div').allInnerTexts();
    await p.reload();
    await el('play').waitFor();
    assert.deepEqual(await p.locator('.words>div').allInnerTexts(), preview);
    await act('back');
    await act('back');
    await act('settings');
    await act('backup');
    async function upload(data) {
      await p.locator('input[type=file]').setInputFiles({
        name: 'sample.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(data)),
      });
      await el('ok').waitFor();
    }
    await upload(old);
    assert.ok(await el('ok').isDisabled());
    assert.match(await txt('.transfer [role=status]'), /小溪.*新同学/);
    await p.locator('.owner-warning input').check();
    assert.ok(await el('ok').isEnabled());
    await act('back'); // 放弃跨学生合并。
    await act('backup');
    await upload({
      title: '新同学专属',
      units: [{ grade: 3, term: 2, unit: 1, words: [{ en: 'jelly', cn: '果冻' }] }],
    });
    await act('ok');
    await p.locator('.unit-select').waitFor();
    await act('campaign');
    await act('back');
    await act('profiles');
    const second = await save();
    assert.equal(second.course.title, '新同学专属');
    assert.equal(second.campaign, 'unit:0');
    assert.deepEqual(second.levels, {});
    await act('use-default');
    await home('小溪', 3, '开启音效');
    await act('map');
    await act('level0');
    assert.equal(await el('sun').getAttribute('aria-pressed'), 'true');
    await act('back');
    await act('back');
    await act('profiles');
    assert.equal((await save()).course, undefined);
    await act('use-' + second.owner.id);
    await home('新同学', 0, '关闭音效');
    await act('profiles');
    assert.equal((await save()).course.title, '新同学专属');
    assert.equal(await p.evaluate(() => localStorage.getItem('wvz-web-v1')), fixture);
    await p.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException();
      };
    });
    await p.reload();
    await p.locator('#temporary button').waitFor();
    await act('profiles');
    assert.equal(await el('add').count(), 0);
    assert.equal(await el('use-default').count(), 0);
    assert.equal((await save()).owner.name, '新同学');
    assert.deepEqual(errors, []);
    console.log(
      '合成旧档、昵称与重名、学生切换、词包和模式隔离、刷新、跨学生确认与临时练习保护通过',
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
