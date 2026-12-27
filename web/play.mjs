// 本地成品只依赖 Node 内置模块，解压后无需 npm 安装或联网。
// 只在内存中提供经过校验的构建清单，不把工作区或浏览器存档作为静态目录。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { lookup } from 'node:dns/promises';

const types = new Map(
  Object.entries({
    html: 'text/html; charset=utf-8',
    js: 'text/javascript; charset=utf-8',
    css: 'text/css; charset=utf-8',
    svg: 'image/svg+xml',
    webp: 'image/webp',
    json: 'application/json',
    webmanifest: 'application/manifest+json',
  }),
);
const output = new URL('./dist/', import.meta.url);
const hash = (bytes) => createHash('sha256').update(bytes).digest('base64');
const worker = readFileSync(new URL('sw.js', output));
const list = worker.toString().match(/^const FILES = (.+);$/m);
if (!list) throw Error('找不到离线资源清单，请重新构建或解压完整文件。');
const files = new Map([['/sw.js', worker]]);
for (const [name, integrity] of JSON.parse(list[1])) {
  if (
    !/^(?:art\/|assets\/)?[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/.test(name) ||
    !types.has(name.split('.').pop())
  )
    throw Error('无法识别的构建文件 ' + name);
  const bytes = readFileSync(new URL(name, output));
  if ('sha256-' + hash(bytes) !== integrity)
    throw Error('文件校验失败，请重新构建或完整解压 ' + name);
  files.set('/' + name, bytes);
}
if (!files.has('/index.html')) throw Error('缺少游戏首页。');
console.log('本地构建校验通过，共 ' + files.size + ' 个文件。');
if (!process.argv.includes('--check')) {
  const port = process.argv.includes('--legacy-address') ? 5173 : 51527;
  const { address } = await lookup('localhost');
  if (address !== '127.0.0.1' && address !== '::1') throw Error('localhost 未指向本机回环地址。');
  const server = createServer((req, res) => {
    if (req.headers.host !== 'localhost:' + port) return res.writeHead(403).end();
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
    let key = req.url.split('?')[0];
    if (key === '/') key = '/index.html';
    const body = files.get(key);
    if (!body) return res.writeHead(404).end();
    res.writeHead(200, {
      'Content-Type': types.get(key.split('.').pop()),
      'Content-Length': body.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
  server.on('error', (error) => {
    console.error(
      error.code === 'EADDRINUSE'
        ? port + ' 端口已被占用。请先确认是否已有本机游戏在运行。'
        : error.message,
    );
    process.exitCode = 1;
  });
  server.listen(port, address, () =>
    console.log('请在浏览器打开 http://localhost:' + port + '/ ，按 Ctrl+C 停止本机服务。'),
  );
}
