import { PLANTS, RECIPES, ZOMBIES } from './level';
import { parseCourse } from './course';
import { studentId, studentName } from './profiles';
import { speak } from './speech';
import { home, map, practice, growthLine } from './screens';
import {
  $,
  actions,
  app,
  button,
  downloadBackup,
  esc,
  head,
  icon,
  pic,
  show,
  store,
  toast,
} from './ui';
import { builtinBank, parseOldBank, validateOldBank } from './words';
import { importKind, parseLegacySave, validProfile } from './store';
import { Rng, newSeed } from './rng';
import { abilityOf, type WordPair, type QuizType } from './types';

function page(title: string, content: string, handler: (a: string) => void) {
  show(
    'study',
    `<section class="paper album">${head(title)}<div class="content">${content}</div></section>`,
  );
  actions(app, (a, el) => {
    if (a === 'pronounce')
      return speak(el.dataset.en!, () => toast('没有可用的本机英语语音，请看单词练习'));
    handler(a);
  });
}
const tabs = (labels: string[], active: number, prefix = 'tab') =>
  `<div class="tabs">${labels.map((s, j) => button(prefix + j, s, j === active ? 'green' : '')).join('')}</div>`;
// 到期词只展示当前能力的题干。拼写先测时不显示英文。
function term(w: WordPair) {
  const due = store.dueTypes(w);
  if (due.length) return '<b>' + esc(due[0] === 'spell' ? w.cn : w.en) + '</b> · 待复测';
  return `<b>${esc(w.en)}</b><button class="pronounce link" data-do="pronounce" data-en="${esc(w.en)}" aria-label="朗读 ${esc(w.en)}">${icon('sound')}</button>${esc(w.cn)}`;
}
const list = (words: WordPair[]) =>
  `<div class="lexicon">${words
    .map((w, j) => {
      const status = store.wordStatus(w);
      const mark = (a: 'sense' | 'spell') =>
        status[a] === 'mastered' ? icon('tick') : status[a] === 'new' ? '未练' : '学习中';
      return `<div><div>${term(w)}<small>识义 ${mark('sense')}　拼写 ${mark('spell')}</small></div>${button('word' + j, '练习', 'link')}</div>`;
    })
    .join('')}</div>`;
const single = (w: WordPair, back: () => void) =>
  practice(
    (store.dueTypes(w)[0] === 'spell' ? ['spell', 'en2cn'] : ['en2cn', 'spell']).map((type) => ({
      word: w,
      type: type as QuizType,
    })),
    '单词练习',
    back,
  );
export function library(tab = 0, scroll = 0) {
  const words = store.allWords();
  const units = Object.values(tab === 0 ? PLANTS : ZOMBIES);
  page(
    '探险图鉴',
    tabs(['植物', '怪物', '单词 · ' + words.length], tab) +
      (tab === 2
        ? list(words)
        : `<div class="units">${units
            .map((u) => {
              const recipe = RECIPES.find((r) => r.result === u.kind);
              return `<article>${pic(u.kind)}<div><h3>${u.name}</h3>
      <small>${'cost' in u ? (recipe ? PLANTS[recipe.a].name + ' + ' + PLANTS[recipe.b].name : '阳光 ' + u.cost + ' · 耐久 ' + u.hp) : '生命 ' + u.hp + ' · ' + (u.boss ? '首领 · 半血冲刺' : u.kind === 'fold' ? '飞行' : u.kind === 'runner' ? '快速' : u.kind === 'walker' ? '普通' : '缓慢')}</small>
      <p>${u.desc}</p></div></article>`;
            })
            .join('')}</div>`),
    (a) => {
      if (a === 'back') home();
      if (a.startsWith('tab')) library(+a.slice(3));
      if (a.startsWith('word')) {
        const pos = $('.content').scrollTop;
        single(words[+a.slice(4)], () => library(tab, pos));
      }
    },
  );
  $('.content').scrollTop = scroll;
}
export function summary() {
  const attempts = store.recent(),
    words = store.allWords();
  const ids = new Set(attempts.map((h) => h.id));
  const week = store.weekly();
  const mistakes = new Map<string, number>();
  attempts.forEach((h) => {
    if (
      h.first === 'wrong' &&
      !store.mastered({ ...store.raw.records[h.id], id: h.id }, abilityOf(h.type))
    )
      mistakes.set(h.id, (mistakes.get(h.id) ?? 0) + 1);
  });
  const focus = words
    .filter((w) => mistakes.has(w.id))
    .sort((a, b) => mistakes.get(b.id)! - mistakes.get(a.id)!);
  page(
    '家长摘要',
    `<h3>最近 7 天</h3><p class="growth">${pic('sprout')}${growthLine()}</p><div class="stats"><div>${ids.size}<small>练过的词</small></div>
    <div>${week.correct} / ${week.attempts}<small>练习独立答对 / 总题数</small></div>
    <div>${week.mastered}<small>新增稳定掌握词</small></div></div>
    <div class="stats"><div>${week.dailyCorrect} / ${week.daily}<small>每天首次答对</small></div>
    <div>${week.retestCorrect} / ${week.retests}<small>到期复测答对</small></div>
    <div>${week.corrected}<small>已纠正</small></div></div>
    <p>借助提示 ${week.hinted} 次　看答案 ${week.revealed} 次（含旧版未区分项）　误选或拼错 ${week.misclicks} 次</p>
    <p>按词义和能力分别统计。看过答案的练习不算独立复测。只有逐题记录参与统计。</p>
    <h3>本周待巩固</h3>
    <p>${focus.map((w) => term(w) + ' × ' + mistakes.get(w.id)).join('　') || '暂无错词'}</p>
    <footer>${focus.length ? button('train', '错词短练', 'green') : ''}${button('backup', '导入与备份')}</footer>
    <h3>本周练过的词</h3>${list(words.filter((w) => ids.has(w.id)))}`,
    (a) => {
      if (a === 'back') home();
      if (a === 'backup') transfer(summary);
      if (a === 'train')
        practice(
          focus.slice(0, 8).map((word) => ({
            word,
            type: attempts.find((h) => h.id === word.id && h.first === 'wrong')!.type,
          })),
          '本周巩固',
          summary,
        );
      if (a.startsWith('word')) single(words.filter((w) => ids.has(w.id))[+a.slice(4)], summary);
    },
  );
}
function startListening(words: WordPair[], back: () => void) {
  const pool = new Rng(newSeed()).shuffle([...words]).slice(0, 8);
  practice(
    pool.map((word) => ({ word, type: 'listen' })),
    '听音选义',
    back,
    words.length < 4 ? store.allWords() : words,
  );
}
function unitPage(back: () => void, index = 0) {
  const course = store.raw.course;
  if (!course) return transfer(back);
  const unit = course.units[index] ?? course.units[0];
  const pool = unit.words;
  const restore = () => unitPage(back, index);
  page(
    '单元练习',
    `<h3>${esc(course.title)}</h3>
    <label class="unit-select">年级 · 学期 · 单元
    <select aria-label="选择年级、学期和单元">${course.units.map((u, j) => `<option value="${j}" ${j === index ? 'selected' : ''}>${esc([u.grade, u.term, u.unit].join(' · '))}</option>`).join('')}</select></label>
    <p>本单元 ${pool.length} 词 · ${pool.length < 6 ? '战役将用内置词补足 6 词' : '每关练 6 词，优先未见词和到期词'}</p>
    <footer>${button('campaign', '用本单元冒险', 'gold')}${button('go', '短练', 'green')}${button('listen', icon('sound') + '听音选义')}${button('import', '导入与备份', 'link')}</footer>
    ${list(pool)}`,
    (a) => {
      if (a === 'back') back();
      if (a === 'import') transfer(restore);
      if (a === 'campaign') {
        store.selectCampaign('unit:' + index);
        map();
      }
      if (a === 'listen') startListening(pool, restore);
      if (a === 'go') {
        const tasks = new Rng(newSeed())
          .shuffle([...pool])
          .slice(0, 8)
          .map((word, i) => ({ word, type: (['en2cn', 'cn2en', 'spell'] as const)[i % 3] }));
        practice(tasks, '单元短练', restore, pool.length < 4 ? store.allWords() : pool);
      }
      if (a.startsWith('word')) single(pool[+a.slice(4)], restore);
    },
  );
  const select = $<HTMLSelectElement>('.unit-select select');
  select.onchange = () => unitPage(back, +select.value);
}
export function packs(
  back = home,
  custom = !!store.raw.importedBank,
  lv = store.raw.legacy?.unlocked ?? 1,
  mode = store.raw.legacy?.mode === 'spell' ? 3 : store.raw.legacy?.mode === 'choice' ? 1 : 0,
) {
  const bank = (custom && store.raw.importedBank) || builtinBank();
  const pool = bank[lv];
  function restore() {
    packs(back, custom, lv, mode);
  }
  page(
    '词包练习',
    `${tabs(['内置 60 词', store.raw.importedBank ? '导入词包' : '导入新词包'], Number(custom), 'bank')}
    <div class="tabs">${button('course', store.raw.course ? esc(store.raw.course.title) + ' · 单元练习' : '导入单元词包', 'green')}</div>
    ${tabs(['一级', '二级', '三级', '四级'], lv - 1, 'level')}
    <p>本级 ${pool.length} 词 · 每轮最多 8 题${pool.length < 4 ? ' · 短练改用拼写，听音借用其他干扰词' : ''}</p>
    ${tabs(['混合', '英选中', '中选英', '拼写'], mode, 'mode')}
    <footer>${button('go', '开始短练', 'gold')}${button('listen', icon('sound') + '听音选义')}${button('campaign', custom ? '用本级冒险' : '用内置词冒险', 'green')}${button('import', '导入与备份', 'link')}</footer>
    ${list(pool)}`,
    (a) => {
      if (a === 'back') back();
      if (a === 'campaign') {
        store.selectCampaign(custom ? 'legacy:' + lv : 'builtin');
        map();
      }
      if (a === 'listen') startListening(pool, restore);
      if (a === 'course') {
        const key = store.raw.campaign;
        unitPage(restore, key?.startsWith('unit:') ? Number(key.slice(5)) : 0);
      }
      if (a === 'import' || (a === 'bank1' && !store.raw.importedBank)) transfer(restore);
      else if (a.startsWith('bank')) packs(back, a === 'bank1', lv, mode);
      if (a.startsWith('level')) packs(back, custom, +a.slice(5) + 1, mode);
      if (a.startsWith('mode')) packs(back, custom, lv, +a.slice(4));
      if (a.startsWith('word')) single(pool[+a.slice(4)], restore);
      if (a === 'go') {
        const types: QuizType[] = ['en2cn', 'cn2en', 'spell'];
        const tasks = new Rng(newSeed())
          .shuffle([...pool])
          .slice(0, 8)
          .map((word, j) => ({ word, type: types[mode ? mode - 1 : j % 3] }));
        practice(tasks, '词包短练', restore, pool);
      }
    },
  );
}
function conflicts(words: WordPair[]) {
  const known = new Map<string, Set<string>>();
  for (const w of [...store.allWords(), ...words]) {
    const key = w.en.toLowerCase();
    if (!known.has(key)) known.set(key, new Set());
    known.get(key)!.add(w.cn);
  }
  const overlap = [...new Set(words.map((w) => w.en.toLowerCase()))].filter(
    (en) => known.get(en)!.size > 1,
  );
  return overlap.length ? '同形异义将分开记录 · ' + overlap.join('、') : '';
}
export function transfer(back: () => void) {
  let apply: (() => void | false) | undefined,
    request = 0;
  page(
    '导入与备份',
    `<div class="transfer">${pic('bag')}<h3>当前学生 · ${esc(studentName())}</h3>
    <p>支持单元词包、旧版四级词表、桌面存档或 Web 备份。<br>导入词包会替换同类词包，保留学习记录。<br><a download href="./course.example.json">下载单元样例</a> · 自编练习词，未经教材审校</p>
    <input type="file" accept=".json,application/json" hidden>
    <footer>${button('read', '选择 JSON', 'green')}${button('save', '导出备份')}</footer>
    <p role="status"></p><footer class="confirm"></footer></div>`,
    (a) => {
      if (a === 'back') back();
      if (a === 'read') $('input').click();
      if (a === 'save') downloadBackup();
      if (a === 'ok' && apply) {
        const execute = apply;
        apply = undefined;
        if (execute() === false) return;
        toast(store.storageOk ? '导入成功' : '已导入本次临时练习');
      }
    },
  );
  const input = $<HTMLInputElement>('input');
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    const id = ++request;
    const msg = $('.transfer p[role]'),
      confirm = $('.confirm');
    apply = undefined;
    confirm.innerHTML = '';
    msg.textContent = '正在读取…';
    try {
      const text = await file.text(),
        data = JSON.parse(text);
      if (id !== request || !msg.isConnected) return;
      const kind = importKind(data);
      let crossStudent = false;
      if (kind === 'backup') {
        if (!validProfile(data)) throw Error('备份格式无效，未更改进度');
        if (
          data.owner !== undefined &&
          (typeof data.owner?.name !== 'string' || typeof data.owner?.id !== 'string')
        )
          throw Error('备份的学生信息不完整');
        crossStudent =
          data.owner && (data.owner.id !== studentId || data.owner.name !== studentName());
        msg.textContent =
          (data.owner ? '备份学生 · ' + data.owner.name : '旧备份未标明学生') +
          '。将向「' +
          studentName() +
          '」合并 ' +
          Object.keys(data.records).length +
          ' 个词的记录和关卡成绩' +
          (data.importedBank || data.course ? '，并按最近修改合并词包与战役选择' : '');
        apply = () => {
          const result = store.importBackup(text);
          if (!result.ok) {
            msg.textContent = result.message;
            confirm.innerHTML = '';
            return false;
          }
          back();
        };
      } else if (kind === 'course') {
        const course = parseCourse(data);
        const words = course.units.flatMap((u) => u.words);
        msg.textContent =
          `${course.title} · ${course.units.length} 个单元 · ${words.length} 词。替换当前单元词包。` +
          conflicts(words);
        apply = () => {
          store.importCourse(course);
          unitPage(() => packs());
        };
      } else if (kind === 'bank') {
        const error = validateOldBank(data);
        if (error) throw Error(error);
        const bank = parseOldBank(data);
        msg.textContent =
          Object.values(bank)
            .map((list, i) => '第 ' + (i + 1) + ' 级 ' + list.length + ' 词')
            .join(' · ') +
          '。' +
          conflicts(Object.values(bank).flat());
        apply = () => {
          store.importOldBank(bank);
          packs(home, true, 1, 0);
        };
      } else {
        const legacy = parseLegacySave(data);
        if (!legacy) throw Error('未找到词表、存档或备份');
        legacy.unlocked = Math.max(legacy.unlocked, store.raw.legacy?.unlocked ?? 1);
        msg.textContent =
          '经典词包 · 第 ' +
          legacy.unlocked +
          ' 级 · ' +
          (legacy.mode === 'spell' ? '拼写' : '选择');
        apply = () => {
          store.raw.legacy = legacy;
          store.save();
          packs(home, false, legacy.unlocked, legacy.mode === 'spell' ? 3 : 1);
        };
      }
      confirm.innerHTML = button('ok', '确认导入', 'gold');
      if (crossStudent) {
        confirm.insertAdjacentHTML(
          'afterbegin',
          '<label class="owner-warning"><input type="checkbox"> 学生信息不同，我确认要合并到当前学生</label>',
        );
        const check = $<HTMLInputElement>('input[type=checkbox]', confirm);
        const ok = $<HTMLButtonElement>('button', confirm);
        ok.disabled = true;
        check.onchange = () => {
          ok.disabled = !check.checked;
        };
      }
    } catch (e) {
      if (id === request)
        msg.textContent = e instanceof SyntaxError ? 'JSON 格式错误' : (e as Error).message;
    }
  };
}
