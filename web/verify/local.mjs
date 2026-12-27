// 每次创建独立回环端口，不使用个人浏览器配置，也不触碰固定游戏地址的存档。
import { preview } from 'vite';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const names = process.argv.slice(2);
if (!names.length)
  names.push(
    'sun',
    'learning',
    'strategy',
    'content',
    'storage',
    'profiles',
    'touch',
    'layout',
    'offline',
  );
if (!existsSync(resolve(root, 'dist/index.html'))) throw Error('请先运行 npm run build');
const v = await preview({ root, preview: { host: '127.0.0.1', port: 0, open: false } });
try {
  const url = 'http://127.0.0.1:' + v.httpServer.address().port + '/';
  for (const name of names) {
    if (!/^[a-z]+$/.test(name) || !existsSync(resolve(root, 'verify', name + '.cjs')))
      throw Error('找不到验收脚本 ' + name);
    console.log('运行', name);
    await new Promise((ok, fail) => {
      const child = spawn(process.execPath, ['verify/' + name + '.cjs'], {
        cwd: root,
        windowsHide: true,
        stdio: 'inherit',
        env: { ...process.env, WVZ_URL: url },
      });
      child.once('error', fail);
      child.once('exit', (code) => (code === 0 ? ok() : fail(Error(name + ' 退出码 ' + code))));
    });
  }
} finally {
  v.httpServer.close();
}
