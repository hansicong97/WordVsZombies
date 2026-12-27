// 以独立 Chrome 验收工作区或已解压的本地包。只有本次启动的服务监听成功才访问 51527。
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { resolve } = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const url = 'http://localhost:51527/';

async function main() {
  const cwd = process.argv[2] || resolve(__dirname, '..');
  const host = spawn(process.execPath, ['play.mjs'], {
    cwd,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const finish = once(host, 'exit');
  let browser;
  try {
    let ready = false;
    host.stdout.setEncoding('utf8');
    for await (const message of host.stdout) {
      process.stdout.write(message);
      if (message.includes(url)) {
        ready = true;
        break;
      }
    }
    assert.ok(ready, '启动失败，请确认本机 51527 端口空闲');
    assert.equal((await fetch(url + 'play.mjs')).status, 404);
    assert.equal((await fetch(url + 'course.example.json', { method: 'HEAD' })).status, 200);
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
    const context = await browser.newContext();
    const errors = [];
    context.on('weberror', (e) => errors.push(e.error().message));
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(url);
    await page.locator('[data-do=settings]').click();
    await page.locator('[data-offline]').filter({ hasText: '离线版已就绪' }).waitFor();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.close();
    host.kill();
    await finish;
    await context.setOffline(true);
    const game = await context.newPage();
    await game.goto(url);
    const act = (id) => game.locator('[data-do="' + id + '"]').click();
    await act('map');
    await act('level0');
    await act('play');
    await act('sprout');
    await act('cover');
    assert.equal(Number(await game.locator('.wallet').innerText()), 50);
    await act('start');
    await game.locator('.overlay .quiz .prompt').waitFor({ timeout: 20000 });
    assert.deepEqual(errors, []);
    console.log('关闭本机服务并断网后，原地址重开、快种中路、开战至经典首题通过。');
  } finally {
    if (host.exitCode === null && !host.killed) host.kill();
    await browser?.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
