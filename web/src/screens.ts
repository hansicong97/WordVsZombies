import { play, applyMakeup, type Result } from './battleScreen';
import { battleBank, dailyPlan, source } from './campaign';
import { garden } from './strategy';
import { summarize } from './scoring';
import { LEVELS, CHAPTERS, ZOMBIES, chapterOf, codeOf, drawWords } from './level';
import { Rng, newSeed } from './rng';
import {
  $,
  actions,
  app,
  button,
  esc,
  head,
  icon,
  motion,
  pic,
  show,
  soundButton,
  sparkle,
  stars,
  store,
  toast,
} from './ui';
import { QuestionDirector, type Entry, type Task } from './quiz';
import { ask } from './quizPanel';
import { type BattleMode, type WordPair, abilityOf } from './types';
import { library, summary, packs, transfer } from './study';
import { today } from './store';
import { sfx } from './sfx';
import { profileScreen } from './profileScreen';
import { studentKey, studentName } from './profiles';

const random = () => new Rng(newSeed());
const best = (i: number) => store.levelStat(LEVELS[i].id)?.best ?? 0;
const total = () =>
  `<div class="score">${icon('star')} ${LEVELS.reduce((n, _, i) => n + best(i), 0)} <small>/ ${LEVELS.length * 3}</small></div>`;
const unseen = (w: WordPair) => {
  const rec = store.raw.records[w.id];
  return !rec?.sense?.attempts && !rec?.spell?.attempts;
};
const priority = (w: WordPair) => (unseen(w) ? 0 : store.dueTypes(w).length ? 1 : 2);
const unlocked = (i: number) => !i || !!store.levelStat(LEVELS[i - 1].id)?.wins;
let preferredMode: BattleMode = 'classic';
try {
  if (localStorage.getItem(studentKey('wvz-mode')) === 'sun') preferredMode = 'sun';
} catch {}
function forget() {
  try {
    sessionStorage.removeItem(studentKey('wvz-round'));
  } catch {}
}

export function home() {
  forget();
  const count = store.reviewTasks().length;
  const next = LEVELS.findIndex((_, i) => !store.levelStat(LEVELS[i].id)?.wins);
  show(
    'home',
    `${sparkle()}<header>${total()}<div class="tools">${button('profiles', '<span>' + esc(studentName()) + '</span>', 'student-button')}${soundButton()}${button('settings', icon('gear'), 'round', '设置')}</div></header>
    <section class="cover"><h1><img src="./art/logo.webp" alt="单词保卫战"></h1>
    ${button('map', icon('play') + (next === 0 ? '开始冒险' : next < 0 ? '冒险地图' : '继续冒险'), 'gold adventure')}
    </section>
    <nav>${[
      ['review', 'book', '今日复习'],
      ['packs', 'bag', '词包练习'],
      ['library', 'glass', '探险图鉴'],
      ['parent', 'cup', '家长摘要'],
    ]
      .map(([id, item, name], i) =>
        button(
          id,
          pic(item) + `<b>${name}</b>${!i && count ? `<em>${count}</em>` : ''}`,
          'shortcut',
        ),
      )
      .join('')}</nav>`,
  );
  actions(app, (a) => {
    sfx.plant();
    if (a === 'map') map();
    if (a === 'review') review();
    if (a === 'library') library();
    if (a === 'packs') packs();
    if (a === 'parent') summary();
    if (a === 'settings') settings();
    if (a === 'profiles') profileScreen(home);
  });
}

function settings() {
  show(
    'study',
    `<section class="paper modal">${pic('bag')}<h2>游戏设置</h2>
    <p>点选或拖动卡片布阵。经典支援按 1–4 选卡。阳光连答开战后按 1–4 答题，Q W E R 选卡。方向键选格，回车种植。空格开战或暂停，Esc 取消选择。</p>
    <footer>${soundButton()}${button('motion', '动效 · ' + (motion() ? '标准' : '精简'))}${button('backup', '导入与备份')}</footer>
    <div data-offline></div>
    <footer>${button('profiles', '本机学生')}${button('home', '回到首页', 'green')}</footer></section>`,
  );
  actions(app, (a) => {
    if (a === 'home') home();
    if (a === 'profiles') profileScreen(settings);
    if (a === 'motion') {
      store.raw.motion = !motion();
      store.save();
      settings();
    }
    if (a === 'backup') transfer(settings);
  });
}
export function map() {
  forget();
  const current = LEVELS.findIndex((_, i) => !store.levelStat(LEVELS[i].id)?.wins);
  const chapters = CHAPTERS.map((_, k) =>
    LEVELS.map((_, j) => j).filter((j) => chapterOf(j) === k),
  );
  const unique = (indices: number[]) => [
    ...new Map(indices.flatMap((j) => LEVELS[j].words).map((w) => [w.id, w])).values(),
  ];
  const active = source(store.raw);
  const words = active.words;
  const missing = words.filter(unseen);
  show(
    'map',
    `${head('冒险地图', total())}${sparkle()}
    <div class="coverage">${button('fill', '已练 ' + (words.length - missing.length) + '/' + words.length + (missing.length ? ' · 待补 ' + missing.length + ' 词' : ' · 全部练过'), 'green')}</div>
    ${active.key === 'builtin' ? '' : button('source', '<span>' + esc(active.name) + '</span> · 切换词包', 'source-badge')}
    <div class="chapters">${CHAPTERS.map(
      (ch, k) =>
        `<section><h3>第 ${k + 1} 章　${ch}</h3>
        ${
          active.key === 'builtin' &&
          chapters[k].every((j) => store.levelStat(LEVELS[j].id)?.wins) &&
          unique(chapters[k]).some(unseen)
            ? button(
                'chapter' + k,
                '补练本章 · ' + unique(chapters[k]).filter(unseen).length + ' 词',
                'green catch-up',
              )
            : ''
        }
        <div class="trail">${chapters[k]
          .map((j) =>
            button(
              'level' + j,
              `<span>${unlocked(j) ? codeOf(j) : icon('lock')}</span><b>${LEVELS[j].name}</b>${stars(best(j))}`,
              'pin ' + (current === j ? 'current' : unlocked(j) ? 'clear' : 'locked'),
            ),
          )
          .join('')}</div></section>`,
    ).join('')}</div>`,
  );
  actions(app, (a) => {
    if (a === 'back') return home();
    if (a === 'source') return packs(map);
    if (a === 'fill' || a.startsWith('chapter')) {
      const list = a === 'fill' ? missing : unique(chapters[+a.slice(7)]).filter(unseen);
      if (!list.length) return toast('所有战役词都练过了！');
      return practice(
        list.slice(0, 8).map((word) => ({ word, type: 'en2cn' })),
        '补练未见词',
        map,
      );
    }
    const i = +a.slice(5);
    if (unlocked(i)) prep(i);
    else toast('先守住「' + LEVELS[i - 1].name + '」');
  });
}
export function growthLine() {
  const g = garden(store.raw);
  return `${g.name} · 开局阳光 +${g.sun}${g.next ? ' · 再掌握 ' + (g.next.at - g.count) + ' 词升级' : ' · 已满级'}`;
}
export function prep(
  i: number,
  pool = drawWords({ ...LEVELS[i], words: battleBank(store.raw, i) }, random(), [], priority),
  mode = preferredMode,
  shown = pool.filter((w) => !store.dueTypes(w).length).map((w) => w.id),
) {
  const active = source(store.raw);
  const l = { ...LEVELS[i], words: battleBank(store.raw, i) },
    ids = pool.map((w) => w.id),
    previewed = new Set(shown);
  store.markPreviewed(pool.filter((w) => previewed.has(w.id)));
  const enemies = new Set(l.waves.flatMap((w) => w.spawns.map((s) => s.kind)));
  const boss = l.waves.flatMap((w) => w.spawns).find((s) => ZOMBIES[s.kind].boss);
  const scout = boss
    ? `首领 · ${ZOMBIES[boss.kind].name}在第 ${boss.row + 1} 路，半血冲刺时用霜芽减速`
    : enemies.has('fold')
      ? '折纸燕前半程飞得快，减速草能让它放慢脚步'
      : l.waves[0].preview;
  const learned = l.words.filter((w) => store.mastered(w, 'sense')).length;
  show(
    'study chapter' + chapterOf(i),
    `<section class="paper prep battle-prep">
    ${head(codeOf(i) + '　' + l.name, stars(best(i)))}
    <div class="briefing"><div class="mission">${pic('map')}<div><h3>${l.chapter} · ${l.rows} 路防守</h3>
      <p class="pace"></p></div><div class="enemies">${[...enemies].map(pic).join('')}</div></div>
    <details class="scout"><summary>${scout}</summary>
      ${l.waves.map((w) => `<div><b>${w.name}</b> · 来敌顺序 ${[...new Set(w.spawns.map((s) => s.row + 1))].join('、')} 路<br>${w.preview}</div>`).join('')}
      <div>每波可移栽一次。点没被啃食的植物，再点空地，就能连同剩余耐久一起搬家。</div>
    </details>
    <div class="mode-pick" role="group" aria-label="战斗模式">
      ${button('classic', pic('plane') + '经典支援')}${button('sun', icon('sun') + '阳光连答')}
    </div>
    <p class="mode-help" aria-live="polite"></p></div>
    <div class="word-group">
    <div class="row"><b>${active.key === 'builtin' ? '本局 6 词' : esc(active.name) + (active.words.length < 6 ? ' · 内置补足 ' + (6 - active.words.length) + ' 词' : '')}</b>${button('change', icon('retry') + (l.words.length > 6 ? '换一组' : '换顺序'), 'link')}</div>
    <div class="words">${pool
      .map((w) =>
        previewed.has(w.id)
          ? `<div>${esc(w.en)}<small>${esc(w.cn)}</small></div>`
          : '<div>到期复测<small>答案已遮住</small></div>',
      )
      .join('')}</div>
    ${ids.some((id) => !previewed.has(id)) ? button('peek', '查看词对 · 今天只练习', 'link') : ''}
    <div class="growth">${pic('sprout')}${growthLine()}　·　本关掌握 ${learned}/${l.words.length}</div>
    <footer>${button('play', '去布阵' + icon('next'), 'gold')}</footer></div>
    </section>`,
  );
  function selectMode(value: BattleMode) {
    mode = value;
    const sun = mode === 'sun';
    for (const el of app.querySelectorAll<HTMLButtonElement>('.mode-pick button'))
      el.setAttribute('aria-pressed', String(el.dataset.do === mode));
    $('.pace').textContent = sun ? '3 波连战 · 不限题数' : '3 波 · 8 题 · 约 2 分钟';
    $('.mode-help').textContent = sun
      ? '首答正确得 25 阳光。答完 6 词、至少 4 词首答正确得学习星。'
      : '答题时暂停战斗，独立答对可赚阳光、发动齐射。';
    try {
      sessionStorage.setItem(
        studentKey('wvz-round'),
        JSON.stringify({ i, ids, mode, day: today(), pack: active.key, previewed: [...previewed] }),
      );
    } catch {}
  }
  selectMode(mode);
  actions(app, (a) => {
    if (a === 'back') map();
    if (a === 'sun' || a === 'classic') {
      selectMode(a);
      preferredMode = a;
      try {
        localStorage.setItem(studentKey('wvz-mode'), a);
      } catch {}
    }
    if (a === 'peek') prep(i, pool, mode, ids);
    if (a === 'change') prep(i, drawWords(l, random(), ids, priority), mode);
    if (a === 'play') play(i, pool, settle, map, mode, previewed);
  });
}
function recap(log: Entry[]) {
  return `<div class="recap">${log.map((e) => `<div>${esc(e.word.en)} <small>${esc(e.word.cn)}</small><b class="${e.first === 'wrong' ? 'red' : ''}">${e.type === 'listen' ? '听音' : abilityOf(e.type) === 'spell' ? '拼写' : '识义'} · ${e.first === 'correct' ? '独立答对' : e.final === 'hinted' ? '借助提示' : '待练'}</b></div>`).join('')}</div>`;
}
function makeup(r: Result) {
  const index = r.makeup.length;
  const q = r.makeupQuestions[index];
  if (!q) return settle(r);
  show('study practice', `${head('补答未完成词')}<div class="stage"></div>`);
  actions(app, (a) => {
    if (a === 'back') settle(r);
  });
  ask(
    $('.stage'),
    q,
    battleBank(store.raw, r.i),
    `${index + 1}/${r.makeupQuestions.length} · 不加阳光`,
    (e) => {
      applyMakeup(r, e);
    },
    () => makeup(r),
    false,
    undefined,
    r.hintedId === q.word.id,
    () => {
      r.hintedId = q.word.id;
    },
  );
}

function settle(r: Result) {
  forget();
  const { win, log, i, pool, mode } = r;
  const history = [...log, ...r.makeup];
  const report = summarize(pool, history);
  const retries = retryTasks(history);
  const sun = mode === 'sun';
  const hasNext = win && i < LEVELS.length - 1;
  const labels = { first: '首答正确', corrected: '已纠正', retry: '还需练', missing: '—' };
  const weak = report.words
    .filter(({ status }) => status === 'retry' || status === 'corrected')
    .slice(0, 2)
    .map(({ word }): Task => ({ word, type: 'spell' }));
  const summary = `<div class="recap">${report.words
    .map(
      ({ word, status }) =>
        `<div>${status === 'missing' ? '未作答' : esc(word.en) + ' <small>' + esc(word.cn) + '</small>'}
    <b class="${status === 'retry' ? 'red' : ''}">${labels[status]}</b></div>`,
    )
    .join('')}</div>`;
  show(
    'study chapter' + chapterOf(i),
    `${sparkle()}<section class="paper results ${sun ? 'sun-results' : ''}">${pic(win ? 'cup' : 'wall')}
    <h2>${win ? (hasNext ? '守住了！' : '九关全通！') : '再布一次阵吧'}</h2>
    ${win ? stars(r.stars) : ''}
    <p>击退 ${r.kills} 只　救场 ${r.planes} 次　独立答对 ${log.filter((e) => e.first === 'correct').length} / ${log.length} 题${sun ? `<br>阳光连答 · 答题赚了 ${icon('sun')} ${r.sunEarned}　首答正确 ${report.firstCorrect} / 6 词` : ''}</p>
    <small>${
      win
        ? '通关、未用纸飞机各得一星。' +
          (sun ? '完成 6 词且至少 4 词首答正确，获得学习星。' : '独立答对至少 6 题，获得学习星。')
        : `<b class="defeat-tip">${esc(r.advice)}</b>`
    }</small>
    ${win ? `<div class="growth">${pic('sprout')}留守 ${r.plantsLeft} 株　${growthLine()}</div>` : ''}
    ${sun ? summary : recap(log)}
    ${sun && win && report.missing.length ? button('makeup', '补答 ' + report.missing.length + ' 词 · 不加阳光', 'green') : ''}
    ${
      sun && history.length
        ? `<details><summary>战斗 ${log.length} 题 · 补答 ${r.makeup.length} 题</summary>
      ${recap(log)}${r.makeup.length ? '补答' + recap(r.makeup) : ''}</details>`
        : ''
    }
    <footer>${button('map', '地图')}${button('retry', '重试', win ? '' : 'gold')}
    ${retries.length ? button('wrong', '再练错词 · ' + retries.length + ' 题', 'green') : ''}
    ${sun && weak.length ? button('spell', '练拼写 · ' + weak.length, 'link') : ''}
    ${hasNext ? button('next', '下一关' + icon('next'), 'gold') : ''}</footer>
    </section>`,
  );
  actions(app, (a) => {
    if (a === 'map') map();
    if (a === 'retry') prep(i, pool, mode);
    if (a === 'next') prep(i + 1, undefined, mode);
    if (a === 'makeup') makeup(r);
    if (a === 'wrong') practice(retries, '错词短练', () => settle(r));
    if (a === 'spell') practice(weak, '薄弱词拼写', () => settle(r));
  });
}
function retryTasks(log: Entry[]): Task[] {
  const tasks = new Map<string, Task>();
  for (const e of log)
    if (e.first === 'wrong')
      tasks.set(e.word.id + abilityOf(e.type), {
        word: e.word,
        type: e.type === 'spell' ? 'spell' : e.type === 'en2cn' ? 'cn2en' : 'en2cn',
      });
  return [...tasks.values()];
}
export function review() {
  const day = dailyPlan(store);
  const queue = store.reviewTasks();
  const batch = queue.slice(0, 8);
  show(
    'study',
    `<div class="paper prep">${head('今日复习')}${pic('book')}
    <h2>${queue.length ? '复习与错词 · ' + queue.length + ' 题' : '今天没有待复习的词'}</h2>
    <p>识义、拼写分开练。连续两次到期复测独立答对，点亮掌握。</p>
    ${
      batch.length
        ? `<div class="recap">${batch
            .map(
              ({ type, reason }, i) =>
                `<div>第 ${i + 1} 题 · ${type === 'spell' ? '拼写' : '识义'}<b>${esc(reason)}</b></div>`,
            )
            .join('')}</div>`
        : ''
    }
    <section class="daily"><b>${esc(day.name)} · 今日练习 ${day.count} / ${day.goal} 词</b>
    ${day.tasks.length ? button('daily', day.count ? '继续每日练习' : '开始每日练习', 'green') : '今日目标已完成'}</section>
    <footer>${queue.length ? button('due', '开始复习 · ' + batch.length + ' 题', 'gold') : ''}
    ${button('packs', '自由练习')}</footer></div>`,
  );
  actions(app, (a) => {
    if (a === 'back') home();
    if (a === 'packs') packs(review);
    if (a === 'daily') practice(day.tasks, '每日练习', review, store.allWords(), 'daily');
    if (a === 'due') practice(batch, '今日复习', review);
  });
}
export function practice(
  tasks: Task[],
  title: string,
  back: () => void,
  bank = store.allWords(),
  mode: 'practice' | 'daily' = 'practice',
) {
  const session = 'practice-' + newSeed();
  const director = new QuestionDirector(
    tasks.map((t) => t.word),
    bank,
    random(),
  );
  const log: Entry[] = [];
  show('study practice', `${head(title)}<div class="stage"></div>`);
  actions(app, (a) => {
    if (a === 'back') back();
  });
  function step() {
    if (log.length === tasks.length) {
      const retry = retryTasks(log);
      show(
        'study',
        `<section class="paper results">${pic('cup')}<h2>短练完成</h2>
        <p>独立答对 ${log.filter((e) => e.first === 'correct').length} / ${log.length} 题</p>
        ${recap(log)}<footer>${button('back', '返回', 'gold')}${retry.length ? button('retry', '再练错词', 'green') : button('again', '再练一轮')}</footer></section>`,
      );
      actions(app, (a) => {
        if (a === 'back') back();
        else practice(a === 'again' ? tasks : retry, title, back, bank);
      });
      return;
    }
    const task = tasks[log.length];
    ask(
      $('.stage'),
      director.buildWith(task.word, task.type),
      bank,
      log.length + 1 + '/' + tasks.length,
      (e) => {
        log.push(e);
        store.record(e.word, e.type, e, { mode, session });
        if (!store.storageOk) $('#temporary').hidden = false;
      },
      step,
    );
  }
  step();
}
