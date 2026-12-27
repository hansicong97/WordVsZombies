import './style.css';
import './sun.css';
import { studentKey } from './profiles';
import { setupOffline } from './offline';
import { today } from './store';
import { home, prep } from './screens';
import { battleBank, source } from './campaign';
import { LEVELS } from './level';
import { app, motion, store, temporary } from './ui';
import { connectStorage } from './persistence';

async function start() {
  const pending = setTimeout(() => {
    app.className = 'study';
    app.innerHTML = '<section class="paper modal" role="status">正在读取本机学习记录…</section>';
  }, 350);
  await connectStorage(store, temporary);
  clearTimeout(pending);
  motion();
  setupOffline();
  try {
    const {
      i,
      ids,
      mode,
      previewed,
      day,
      pack = 'builtin',
    } = JSON.parse(sessionStorage.getItem(studentKey('wvz-round')) || 'null') ?? {};
    if (
      pack === source(store.raw).key &&
      Number.isInteger(i) &&
      LEVELS[i] &&
      (!i || store.levelStat(LEVELS[i - 1].id)?.wins) &&
      Array.isArray(ids) &&
      ids.length === 6 &&
      new Set(ids).size === 6
    ) {
      const bank = battleBank(store.raw, i);
      const words = ids.map((id) => bank.find((w) => w.id === id)!);
      if (words.every(Boolean))
        return prep(
          i,
          words,
          mode === 'sun' ? 'sun' : 'classic',
          day === today() && Array.isArray(previewed) ? previewed : undefined,
        );
    }
  } catch {}
  home();
}
start();
