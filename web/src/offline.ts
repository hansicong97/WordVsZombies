/// <reference types="vite/client" />
import './offline.css';
import { app, store } from './ui';
import { flushStorage } from './persistence';

/** 等首屏加载后再安装。更新只允许从设置页手动应用，不在战斗中重新载入。 */
export function setupOffline() {
  const supported = import.meta.env.PROD && 'serviceWorker' in navigator;
  let registration: ServiceWorkerRegistration | undefined;
  let message = supported ? '离线资源准备中' : '当前环境未启用离线版';
  let applying = false;
  let checking = false;
  const watched = new WeakSet<ServiceWorker>();

  function render() {
    const waiting = registration?.active && registration.waiting;
    const settings = app.querySelector<HTMLElement>('[data-offline]');
    if (settings) {
      settings.replaceChildren(message + '　');
      if (supported) {
        const button = document.createElement('button');
        button.className = 'link';
        button.dataset.offlineAction = waiting ? 'update' : 'check';
        button.textContent = waiting ? '更新并重开' : '检查更新';
        button.disabled = checking || applying || !!registration?.installing;
        button.onclick = waiting ? apply : check;
        settings.append(button);
      }
    }
    const tools = app.querySelector(':scope.home > header .tools');
    const badge = tools?.querySelector('[data-new-version]');
    if (!waiting) badge?.remove();
    if (tools && waiting && !badge) {
      const prompt = document.createElement('button');
      prompt.dataset.newVersion = '';
      prompt.className = 'green';
      prompt.textContent = '有新版';
      prompt.onclick = () => tools.querySelector<HTMLButtonElement>('[data-do=settings]')?.click();
      tools.prepend(prompt);
    }
  }
  function status(note: string) {
    message = note;
    render();
  }
  async function apply() {
    const waiting = registration?.waiting;
    if (!waiting || applying) return;
    applying = true;
    status('正在保存进度');
    const saved = await flushStorage(store);
    if (!saved || !app.querySelector('[data-offline]')) {
      applying = false;
      return status(saved ? '新版已就绪' : '请先导出临时进度');
    }
    status('正在切换新版');
    try {
      waiting.postMessage('apply-update');
    } catch {
      applying = false;
      status('更新已变化，请重新检查');
    }
  }
  function observe() {
    const worker = registration?.installing;
    if (worker && !watched.has(worker)) {
      watched.add(worker);
      worker.addEventListener('statechange', () => {
        if (worker.state === 'redundant') {
          status(registration?.active ? '更新失败，已保留原版' : '离线准备失败，可重新检查');
        } else observe();
      });
    }
    status(
      registration?.active && registration.waiting
        ? '新版已就绪'
        : worker
          ? '正在准备离线资源'
          : registration?.active
            ? '离线版已就绪'
            : '正在启动离线版',
    );
  }
  async function check() {
    if (checking) return;
    checking = true;
    status('正在检查版本');
    try {
      if (registration) await registration.update();
      else {
        registration = await navigator.serviceWorker.register('./sw.js', {
          updateViaCache: 'none',
        });
        registration.addEventListener('updatefound', observe);
      }
      observe();
    } catch {
      status(registration?.active ? '无法检查，已保留原版' : '暂时无法下载离线版');
    } finally {
      checking = false;
      render();
    }
  }
  new MutationObserver(render).observe(app, { childList: true });
  render();
  if (!supported) return;
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data === 'close-other-pages') {
      applying = false;
      status('请先关闭其他游戏页再更新');
    }
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (applying && app.querySelector('[data-offline]')) location.reload();
    else {
      applying = false;
      observe();
    }
  });
  const schedule = () =>
    setTimeout(() => {
      if (!registration && !app.classList.contains('battle')) void check();
      else if (!registration) schedule();
    }, 1800);
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
}
