import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// 只收录本次构建输出和 public 素材，避免意外缓存输出目录里的其它文件。
function offlineBuild(): Plugin {
  let publicDir: string;
  return {
    name: 'wvz-offline',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    writeBundle({ dir }, bundle) {
      if (!dir) throw Error('离线版需要目录形式的构建输出');
      const filenames = new Set(Object.keys(bundle));
      for (const file of readdirSync(publicDir, { recursive: true, withFileTypes: true })) {
        if (file.isFile())
          filenames.add(
            relative(publicDir, resolve(file.parentPath, file.name)).replaceAll('\\', '/'),
          );
      }
      const entries = [...filenames].sort().map((name) => {
        const bytes = readFileSync(resolve(dir, name));
        return [name, 'sha256-' + createHash('sha256').update(bytes).digest('base64')];
      });
      const worker = readFileSync(new URL('./pwa/worker.js', import.meta.url), 'utf8');
      const source = 'const FILES = ' + JSON.stringify(entries) + ';\n' + worker;
      const version = createHash('sha256').update(source).digest('hex').slice(0, 20);
      writeFileSync(resolve(dir, 'sw.js'), 'const VERSION = "' + version + '";\n' + source);
    },
  };
}

export default defineConfig({
  plugins: [offlineBuild()],
  base: './',
  server: { port: 5174, host: 'localhost', strictPort: true },
  build: { outDir: 'dist', sourcemap: false },
  test: { environment: 'node' },
});
