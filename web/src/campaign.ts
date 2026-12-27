import type { Profile } from './learning';
import { today, type Store } from './store';
import { ALL, LEVELS } from './level';
import type { Task } from './quiz';
import type { WordPair } from './types';

export function source(profile: Profile) {
  const key = profile.campaign ?? 'builtin';
  const index = Number(key.split(':')[1]);
  const unit = profile.course?.units[index];
  const level = profile.importedBank?.[index];
  if (key.startsWith('unit:') && unit)
    return { key, name: [unit.grade, unit.term, unit.unit].join(' · '), words: unit.words };
  if (key.startsWith('legacy:') && level)
    return { key, name: '导入词包 · 第 ' + index + ' 级', words: level };
  return { key: 'builtin', name: '内置冒险', words: ALL };
}

// 只补足六词门槛。排除同形或同义的备用词，保证任一方向都能构造四个互异选项。
export function battleBank(profile: Profile, i: number) {
  const active = source(profile);
  if (active.key === 'builtin') return LEVELS[i].words;
  if (active.words.length >= 6) return active.words;
  const bank = [...active.words];
  for (const w of [...LEVELS[i].words, ...ALL]) {
    if (bank.length === 6) break;
    if (!bank.some((item) => item.en.toLowerCase() === w.en || item.cn === w.cn)) bank.push(w);
  }
  return bank;
}

/** 每日目标按所选词库当天实际作答的不同词义计算，刷新或中途返回可接着练。 */
export function dailyPlan(store: Store) {
  const active = source(store.raw);
  const goal = Math.min(8, active.words.length);
  const day = today();
  const done = new Set(
    (store.raw.history ?? []).filter((h) => h.day === day && h.mode === 'daily').map((h) => h.id),
  );
  const todo = active.words.filter((w) => !done.has(w.id));
  const count = Math.min(goal, active.words.length - todo.length);
  const tasks: Task[] = [];
  function add(task: Task) {
    if (tasks.length + count < goal && !tasks.some((t) => t.word.id === task.word.id))
      tasks.push(task);
  }
  store.reviewTasks(todo).forEach(add);
  const last = (w: WordPair) => {
    const r = store.raw.records[w.id];
    if (!r?.sense.attempts && !r?.spell.attempts) return '';
    return [r.sense, r.spell]
      .filter((s) => s.attempts)
      .map((s) => s.lastDay)
      .sort()
      .pop()!;
  };
  for (const word of todo.sort((a, b) => last(a).localeCompare(last(b)))) {
    if (tasks.length + count >= goal) break;
    const rec = store.raw.records[word.id];
    const type =
      rec?.sense.attempts && !rec.spell.attempts
        ? 'spell'
        : (tasks.length + count) % 2 === 0
          ? 'en2cn'
          : 'cn2en';
    add({ word, type });
  }
  return { tasks, goal, count, name: active.name };
}
