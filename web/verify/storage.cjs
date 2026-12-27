// 在临时 Chrome 上下文里使用合成 v1 记录，直接验证生产页面及原生 IndexedDB 事务。
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const url = process.env.WVZ_URL || 'http://localhost:51527/';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname));

function fixture(n) {
  const day = '2026-01-01';
  const empty = {
    attempts: 0,
    firstCorrect: 0,
    lastFinal: 'wrong',
    lastDay: day,
    nextDue: day,
    correctDays: [],
    streak: 0,
  };
  return JSON.stringify({
    version: 1,
    records: {
      book: {
        en: 'book',
        cn: '书',
        spell: empty,
        sense: {
          ...empty,
          attempts: n,
          firstCorrect: n - 1,
          correctDays: [day],
          lastFinal: 'revealed',
        },
      },
    },
    levels: { L1: { best: 3, wins: 2, plays: 3 } },
    importedBank: null,
    pendingPractice: [{ id: 'book', en: 'book', cn: '书' }],
    history: Array.from({ length: n }, (_, i) => ({
      key: 'legacy-' + i,
      id: 'book',
      type: 'en2cn',
      day,
      first: i === n - 1 ? 'wrong' : 'correct',
      final: i === n - 1 ? 'revealed' : 'correct',
    })),
  });
}

async function disk(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('wvz-web-v2:default');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(['snapshot', 'attempts']);
          const snapshot = tx.objectStore('snapshot').get('current');
          const attempts = tx.objectStore('attempts');
          const count = attempts.count();
          const books = attempts.index('id').count('book');
          const day = attempts.index('day').count('2026-01-01');
          tx.oncomplete = () => {
            db.close();
            resolve({
              snapshot: snapshot.result,
              count: count.result,
              books: books.result,
              day: day.result,
            });
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
  );
}

const act = (p, id) => p.locator('[data-do="' + id + '"]').click();
async function answer(p) {
  await act(p, 'packs');
  await act(p, 'go');
  await p.locator('.quiz').waitFor();
  await p.waitForTimeout(240);
  await act(p, 'reveal');
  await p.locator('.feedback').waitFor();
}
async function download(p, selector) {
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator(selector).click()]);
  return JSON.parse(await fs.readFile(await file.path(), 'utf8'));
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const errors = [];
  async function start(seed, fail = '') {
    const context = await browser.newContext();
    const p = await context.newPage();
    p.setDefaultTimeout(12000);
    p.context().on('weberror', (err) => errors.push(err.error().message));
    await p.context().addInitScript(
      ({ seed, fail }) => {
        if (!location.protocol.startsWith('http')) return;
        if (!localStorage.getItem('wvz-web-v1')) localStorage.setItem('wvz-web-v1', seed);
        window.attemptWrites = 0;
        if (fail === 'open')
          IDBFactory.prototype.open = () => {
            throw new DOMException('test', 'SecurityError');
          };
        for (const method of ['add', 'put']) {
          const original = IDBObjectStore.prototype[method];
          IDBObjectStore.prototype[method] = function (...args) {
            if (this.name === 'attempts') window.attemptWrites++;
            if (
              (fail === 'migrate' && window.attemptWrites === 2) ||
              (window.full && this.name === 'snapshot')
            )
              throw new DOMException('test', 'QuotaExceededError');
            return original.apply(this, args);
          };
        }
      },
      { seed, fail },
    );
    await p.goto(url);
    await p.locator('.home').waitFor();
    return p;
  }
  try {
    const n = 30000;
    const seed = fixture(n);
    const p = await start(seed);
    const first = await disk(p);
    assert.equal(first.count, n);
    assert.equal(first.day, n);
    assert.equal(first.books, n);
    assert.equal(first.snapshot.count, n);
    assert.equal(first.snapshot.data.history, undefined);
    assert.equal(first.snapshot.data.levels.L1.best, 3);
    assert.equal(first.snapshot.data.pendingPractice[0].id, 'book');
    assert.equal(await p.evaluate(() => window.attemptWrites), n);

    const stale = await p.context().newPage();
    await stale.goto(url);
    await stale.locator('.home').waitFor();
    assert.equal(await stale.evaluate(() => window.attemptWrites), 0);
    await answer(p);
    const after = await disk(p);
    assert.equal(after.count, n + 1);
    assert.equal(after.snapshot.count, n + 1);
    assert.equal(await p.evaluate(() => window.attemptWrites), n + 1);
    assert.ok(await p.evaluate((v) => localStorage.getItem('wvz-web-v1') === v, seed));

    await answer(stale);
    await stale.locator('#temporary button').waitFor();
    assert.match(await stale.locator('#temporary').innerText(), /其他页面/);
    assert.equal((await disk(stale)).snapshot.revision, after.snapshot.revision);
    const other = await download(stale, '#temporary button');
    assert.equal(other.history.length, n + 1);
    await stale.close();
    await p.reload();
    await act(p, 'settings');
    await act(p, 'backup');
    const exported = await download(p, '[data-do=save]');
    assert.equal(exported.history.length, n + 1);
    assert.equal(exported.levels.L1.best, 3);
    for (let i = 0; i < 2; i++) {
      await p.locator('input[type=file]').setInputFiles({
        name: 'fixture.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(other)),
      });
      await act(p, 'ok');
      await act(p, 'backup');
      assert.equal((await disk(p)).count, n + 2);
      assert.equal(await p.evaluate(() => window.attemptWrites), 1);
    }
    await p.reload();
    await act(p, 'settings');
    await act(p, 'backup');
    assert.equal((await download(p, '[data-do=save]')).history.length, n + 2);
    await p.context().close();
    console.log('迁移 30,000 题、日/词索引、单次追加、双标签冲突导出、倒回导入两次与刷新通过');

    const small = fixture(6);
    for (const fail of ['migrate', 'open', 'quota']) {
      const tab = await start(small, fail);
      if (fail === 'quota')
        await tab.evaluate(() => {
          window.full = true;
        });
      await answer(tab);
      const saved = await download(tab, '#temporary button');
      assert.equal(saved.history.length, 7);
      assert.equal(saved.levels.L1.best, 3);
      assert.ok(await tab.evaluate((v) => localStorage.getItem('wvz-web-v1') === v, small));
      if (fail !== 'open') {
        const result = await disk(tab);
        assert.equal(result.count, fail === 'migrate' ? 0 : 6);
        assert.equal(result.snapshot?.count, fail === 'migrate' ? undefined : 6);
      }
      await tab.context().close();
    }
    assert.deepEqual(errors, []);
    console.log('迁移中断、打开被拒、写满回滚及临时练习导出通过');
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
