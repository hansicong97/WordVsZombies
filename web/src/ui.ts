import { stopSpeech } from './speech';
import { sfx } from './sfx';
import { Store, today } from './store';
import { inkArt } from './inkArt';
import { ZOMBIES } from './level';
import { studentId, studentName } from './profiles';

export const app = document.querySelector<HTMLElement>('#app')!;
export const store = new Store(studentId);
export function downloadBackup() {
  const link = document.createElement('a');
  const name = studentName();
  link.href = URL.createObjectURL(
    new Blob([store.exportBackup(name)], { type: 'application/json' }),
  );
  link.download = '单词保卫战-' + name.replace(/[\\/:*?"<>|]/g, '_') + '-' + today() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
export function temporary(reason: string) {
  const banner = $('#temporary');
  banner.hidden = false;
  banner.setAttribute('role', 'alert');
  const download = document.createElement('button');
  download.textContent = '导出备份';
  download.style.pointerEvents = 'auto';
  download.onclick = downloadBackup;
  banner.replaceChildren(reason + ' · 临时练习　', download);
}
export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector<T>(sel)!;
export const esc = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export const art = (name: string) => './' + 'art/' + name + '.webp';
export const cast = [
  'sprout',
  'wall',
  'slow',
  'bloom',
  'frost',
  'solar',
  'walker',
  'runner',
  'armor',
];
export const boxes = [
  [20, 0, 395, 396],
  [438, 5, 422, 390],
  [868, 0, 444, 395],
  [0, 409, 415, 381],
  [423, 397, 399, 397],
  [844, 398, 468, 394],
  [8, 804, 394, 382],
  [423, 829, 353, 359],
  [832, 795, 461, 394],
];
const items = ['book', 'bag', 'map', 'glass', 'plane', 'cup'];
export function pic(key: string) {
  const ink = inkArt.get(key);
  if (ink) {
    const { name, desc } = ZOMBIES[key];
    return `<img class="pic" src="${ink}" alt="${name}" title="${name} · ${desc}" draggable="false">`;
  }
  const actor = cast.includes(key);
  const n = (actor ? cast : items).indexOf(key);
  if (actor) {
    const [x, y, w, h] = boxes[n];
    return `<i aria-hidden="true" class="pic cast" style="background-size:${(1312 / w) * 100}% ${(1199 / h) * 100}%;background-position:${(x / (1312 - w)) * 100}% ${(y / (1199 - h)) * 100}%;aspect-ratio:${w}/${h}"></i>`;
  }
  return `<i aria-hidden="true" class="pic item" style="background-position:${(n % 3) * 50}% ${Math.floor(n / 3) * 100}%"></i>`;
}
const paths: Record<string, string> = {
  back: 'M20 12H4m7-7-7 7 7 7',
  next: 'M5 12h14m-7-7 7 7-7 7',
  close: 'M6 6l12 12M6 18 18 6',
  play: 'M6 4v16l13-8Z',
  sound: 'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8m3-11q7 7 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3ZM16 10l5 5m0-5-5 5',
  gear: 'M10 2h4l.7 2.6 2 .9 2.5-1.1 2.2 3.7-2 2v3.8l2 2-2.2 3.7-2.5-1.1-2 .9L14 22h-4l-.7-2.6-2-.9-2.5 1.1-2.2-3.7 2-2v-3.8l-2-2 2.2-3.7 2.5 1.1 2-.9ZM15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 1 1 6.6 0',
  lock: 'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3m-4 5v1',
  star: 'M12 2l3 6.5 7 1-5 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-5 7-1Z',
  sun: 'M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.6 1.6M18.4 18.4 20 20M4 20l1.6-1.6M18.4 5.6 20 4',
  pause: 'M7 5h2v14H7ZM15 5h2v14h-2Z',
  retry: 'M4 10a8 8 0 1 1 1 7M3 4v7h7',
  tick: 'M4 12l5 5L20 6',
  home: 'M2 11l10-9 10 9M5 9v12h5v-7h4v7h5V9',
  fuse: 'M8 2l1.9 6.1L16 10l-6.1 1.9L8 18l-1.9-6.1L0 10l6.1-1.9ZM18 13l1.4 3.6L23 18l-3.6 1.4L18 23l-1.4-3.6L13 18l3.6-1.4Z',
  del: 'M9 5h13v14H9l-7-7Zm3 4 6 6m0-6-6 6',
};
export const icon = (key: string) =>
  `<svg aria-hidden="true" class="ico ${key}" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>`;
export const stars = (n: number) =>
  `<span class="stars" aria-label="${n} 星">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'lit' : ''}">${icon('star')}</i>`).join('')}</span>`;
export const button = (action: string, label: string, cls = '', aria = '') =>
  `<button data-do="${action}" class="${cls}" ${aria ? `aria-label="${aria}" title="${aria}"` : ''}>${label}</button>`;
export const soundButton = () =>
  button(
    'sound',
    icon(sfx.enabled ? 'sound' : 'mute'),
    'round',
    sfx.enabled ? '关闭音效' : '开启音效',
  );
export function actions(
  root: HTMLElement,
  handle: (action: string, el: HTMLButtonElement) => void,
) {
  root.onclick = (e) => {
    const el = (e.target as Element).closest<HTMLButtonElement>('button[data-do]');
    if (!el || el.disabled || !root.contains(el)) return;
    e.stopPropagation();
    if (el.dataset.do === 'sound') {
      sfx.toggle();
      el.outerHTML = soundButton();
      sfx.plant();
      return;
    }
    handle(el.dataset.do!, el);
  };
}
export function motion() {
  const reduced =
    store.raw.motion === undefined
      ? matchMedia('(prefers-reduced-motion: reduce)').matches
      : !store.raw.motion;
  document.body.classList.toggle('reduced', reduced);
  return !reduced;
}
let dispose = () => {};
export function show(cls: string, html: string, onExit = () => {}) {
  stopSpeech();
  dispose();
  dispose = onExit;
  $('#toast')
    .getAnimations()
    .forEach((a) => a.cancel());
  app.className = cls;
  app.innerHTML = html;
  app.onclick = null;
  document.onkeydown = null;
  document.onvisibilitychange = null;
  window.onblur = null;
  document.querySelector('#temporary')!.toggleAttribute('hidden', store.storageOk);
  app.focus({ preventScroll: true });
}
export function toast(message: string) {
  const box = $('#toast');
  box.textContent = message;
  box.getAnimations().forEach((a) => a.cancel());
  box.animate([{ opacity: 1 }, { opacity: 1, offset: 0.83 }, { opacity: 0 }], { duration: 2300 });
}
export const head = (title: string, extra = '') =>
  `<header>${button('back', icon('back'), 'round', '返回')}<h2>${title}</h2>${extra}${soundButton()}</header>`;
export function sparkle() {
  return `<div class="lights">${Array.from({ length: 24 }, (_, i) => `<i style="left:${(i * 31) % 100}%;top:${(i * 17) % 100}%;animation-delay:-${i * 0.73}s"></i>`).join('')}</div>`;
}
