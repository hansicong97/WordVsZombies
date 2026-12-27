import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL, LEVELS, drawWords } from '../src/level';
import { Rng } from '../src/rng';
import { judge } from '../src/quiz';
import { Store, normalizeProfile, validProfile } from '../src/store';
import { SunQuestions } from '../src/sunQuestions';
import { canonicalWord, parseOldBank } from '../src/words';

const right = { first: 'correct', final: 'correct' } as const;
const reveal = { first: 'wrong', final: 'revealed' } as const;
const hint = { first: 'wrong', final: 'hinted' } as const;
const apple = ALL[0];
const day = (d: number) => vi.setSystemTime(new Date(2026, 0, d, 12));

beforeEach(() => {
  vi.useFakeTimers();
  day(1);
});
afterEach(() => vi.useRealTimers());

describe('分开记录练习、纠正和独立复测', () => {
  it('当天先错后对、换向和跨能力看过答案均不算独立复测', () => {
    const s = new Store();
    for (const d of [1, 2]) {
      day(d);
      s.record(apple, 'en2cn', { ...reveal, wrongPick: '不要保存输入' });
      expect(s.takePendingPractice()).toEqual([apple]);
      s.record(apple, 'cn2en', right);
      s.record(apple, 'spell', right);
      expect(s.takePendingPractice()).toBeNull();
    }
    expect(s.mastered(apple, 'sense')).toBe(false);
    expect(s.raw.records.apple.sense.correctDays).toEqual([]);
    expect(s.raw.records.apple.spell.correctDays).toEqual([]);
    expect(s.raw.records.apple.sense.nextDue).toBe('2026-01-03');
    expect(s.weekly()).toMatchObject({
      attempts: 6,
      correct: 4,
      corrected: 2,
      daily: 2,
      dailyCorrect: 0,
      retests: 1,
      retestCorrect: 0,
      misclicks: 2,
      revealed: 0,
      mastered: 0,
    });
    expect(s.exportBackup()).not.toContain('不要保存输入');
  });

  it('连续到期复测通过才掌握，提前练习不推迟，后续失误需要巩固', () => {
    const s = new Store();
    for (const d of [1, 2, 3, 4]) {
      day(d);
      s.record(apple, 'spell', right);
      expect(s.mastered(apple, 'spell')).toBe(false);
    }
    expect(s.raw.records.apple.spell.nextDue).toBe('2026-01-05');
    day(5);
    s.record(apple, 'spell', right);
    expect(s.mastered(apple, 'spell')).toBe(true);
    expect(s.raw.records.apple.spell.nextDue).toBe('2026-01-12');
    expect(s.weekly()).toMatchObject({ retests: 2, retestCorrect: 2, mastered: 1 });
    s.record(apple, 'spell', reveal);
    expect(s.mastered(apple, 'spell')).toBe(false);
    expect(s.wordStatus(apple)).toEqual({ sense: 'new', spell: 'due' });
    s.record(apple, 'spell', hint);
    day(6);
    s.record(apple, 'spell', right);
    expect(s.mastered(apple, 'spell')).toBe(false);
    expect(s.weekly()).toMatchObject({ hinted: 1, revealed: 1 });
  });

  it('预览不算练习，跨页面、导出导入后当天仍不能借预览获得复测', () => {
    const s = new Store();
    s.markPreviewed([apple]);
    expect(s.raw.records.apple).toBeUndefined();
    s.record(apple, 'cn2en', right, { mode: 'sun', session: 's1' });
    expect(s.raw.records.apple.sense.nextDue).toBe('2026-01-02');
    day(2);
    s.markPreviewed([apple]);
    const restored = new Store();
    expect(restored.importBackup(s.exportBackup()).ok).toBe(true);
    restored.record(apple, 'en2cn', right);
    expect(restored.raw.records.apple.sense.nextDue).toBe('2026-01-03');
    expect(restored.weekly()).toMatchObject({ daily: 0, retests: 0, correct: 2 });
    day(3);
    restored.record(apple, 'cn2en', right);
    expect(restored.weekly()).toMatchObject({ daily: 1, retests: 1, retestCorrect: 1 });
    expect(restored.recent()[0]).toMatchObject({ mode: 'sun', session: 's1' });
  });

  it('错词合并到期任务，逾期优先，同日重错的词轮转到后面', () => {
    const s = new Store();
    ALL.slice(0, 10).forEach((w) => s.record(w, 'en2cn', reveal));
    day(2);
    s.record(ALL[10], 'spell', reveal);
    s.record(ALL[10], 'cn2en', hint);
    const first = s.reviewTasks();
    expect(first.length).toBe(12);
    expect(first[0].reason).toMatch(/逾期.*错词/);
    first.slice(0, 8).forEach(({ word, type }) => s.record(word, type, reveal));
    expect(
      s
        .reviewTasks()
        .slice(0, 4)
        .map((t) => t.word),
    ).toEqual([ALL[8], ALL[9], ALL[10], ALL[10]]);
    expect(s.reviewTasks([apple, apple])).toHaveLength(1);
  });

  it('固定第一项，两日反复选择也不能提前掌握', () => {
    const level = LEVELS[0];
    for (let i = 1; i <= 200; i++) {
      const store = new Store();
      const words = drawWords(level, new Rng(i));
      for (const d of [1, 2]) {
        day(d);
        const q = new SunQuestions(words, level.words, new Rng(250000 + i * 3 + d));
        for (let j = 0; j < 48; j++) {
          const task = q.next();
          const outcome = judge(task, task.options[0], false);
          if (outcome.first === 'wrong') q.noteWrong(task.word);
          store.record(task.word, task.type, outcome);
        }
      }
      expect(words.some((w) => store.mastered(w, 'sense'))).toBe(false);
    }
  });
});

describe('词义迁移和备份合并', () => {
  it('分离同形异义，旧编号迁移到记录中保留的释义，重导不重复', () => {
    const bank = parseOldBank({
      levels: {
        1: [{ en: 'pen', cn: '围栏' }],
        2: [{ en: 'pen', cn: '钢笔' }],
        3: [{ en: 'Book', cn: '预订' }],
        4: [{ en: 'book', cn: '书' }],
      },
    });
    expect([1, 2, 3, 4].map((i) => bank[i][0].id)).toEqual([
      'pen:围栏',
      'pen',
      'book:预订',
      'book',
    ]);
    const src = new Store();
    src.importOldBank(bank);
    src.record(bank[1][0], 'en2cn', reveal);
    const old = JSON.parse(src.exportBackup());
    old.records.pen = old.records['pen:围栏'];
    delete old.records['pen:围栏'];
    old.history[0].id = old.pendingPractice[0].id = old.importedBank[1][0].id = 'pen';
    delete old.practiceEdits;
    const s = new Store();
    s.record(bank[2][0], 'cn2en', right);
    for (let n = 0; n < 2; n++) expect(s.importBackup(JSON.stringify(old)).ok).toBe(true);
    expect(s.raw.records.pen.sense.firstCorrect).toBe(1);
    expect(s.raw.records['pen:围栏'].sense.attempts).toBe(1);
    expect(s.allWords().filter((w) => w.en === 'pen')).toHaveLength(2);
    expect(s.takePendingPractice()).toEqual([canonicalWord({ en: 'pen', cn: '围栏' })]);
  });

  it('合并按时间重放，导入顺序不影响结果，重复导入不计数', () => {
    const a = new Store(),
      b = new Store();
    a.record(apple, 'cn2en', reveal);
    vi.advanceTimersByTime(100);
    b.record(apple, 'en2cn', right);
    const forward = a.exportBackup(),
      backward = b.exportBackup();
    expect(a.importBackup(backward).ok).toBe(true);
    expect(b.importBackup(forward).ok).toBe(true);
    expect(a.importBackup(backward).ok).toBe(true);
    expect(a.raw).toEqual(b.raw);
    expect(a.raw.records.apple.sense).toMatchObject({
      attempts: 2,
      firstCorrect: 1,
      nextDue: '2026-01-02',
      correctDays: [],
    });
    expect(a.takePendingPractice()).toBeNull();
    expect(a.raw.history).toHaveLength(2);
  });

  it('判定旧版同日顺序不明的冲突时，不算有效首答', () => {
    const source = (correct: boolean) => {
      const s = new Store();
      s.record(apple, 'spell', correct ? right : reveal);
      const raw = JSON.parse(s.exportBackup());
      delete raw.history[0].at;
      delete raw.practiceEdits;
      return JSON.stringify(raw);
    };
    const left = new Store(),
      rightStore = new Store();
    const one = source(true),
      two = source(false);
    for (const text of [one, two]) left.importBackup(text);
    for (const text of [two, one]) rightStore.importBackup(text);
    expect(left.raw).toEqual(rightStore.raw);
    expect(left.raw.records.apple.spell.correctDays).toEqual([]);
  });

  it('已清短练项不会被旧快照复活，仍能记录后续新错题', () => {
    const s = new Store();
    s.setPendingPractice([ALL[0], ALL[1]]);
    const backup = s.exportBackup();
    s.setPendingPractice([ALL[1]]);
    const cleared = s.exportBackup();
    expect(s.importBackup(backup).ok).toBe(true);
    expect(s.takePendingPractice()).toEqual([ALL[1]]);
    const restored = new Store();
    restored.importBackup(backup);
    restored.importBackup(cleared);
    expect(restored.takePendingPractice()).toEqual([ALL[1]]);
    restored.record(ALL[0], 'spell', reveal);
    expect(restored.takePendingPractice()).toContainEqual(ALL[0]);
  });

  it('拒绝无效日期、重复日期、矛盾汇总与题次编号冲突，不修改现有记录', () => {
    const s = new Store();
    s.record(apple, 'en2cn', right);
    const original = structuredClone(s.raw);
    for (const mutate of [
      (p: any) => p.records.apple.sense.correctDays.push('2026-01-01'),
      (p: any) => (p.records.apple.sense.lastDay = '2026-99-99'),
      (p: any) => (p.history[0].day = '2026-02-29'),
      (p: any) => (p.records.apple.sense.firstCorrect = 0),
      (p: any) => p.history.push(p.history[0]),
      (p: any) => (p.history[0].final = 'hinted'),
      (p: any) => (p.history[0].type = 'cn2en'),
    ]) {
      const p = structuredClone(original);
      mutate(p);
      expect(s.importBackup(JSON.stringify(p)).ok).toBe(false);
      expect(s.raw).toEqual(original);
    }
    expect(validProfile(normalizeProfile(original))).toBe(true);
  });

  it('每题只保存一次，导入增量不包含旧记录，补星不重复结算', () => {
    const s = new Store('separate');
    const append: number[] = [];
    s.attach(s.raw, (_, entries) => append.push(entries.length));
    s.record(apple, 'spell', reveal);
    const next = new Store();
    next.record(ALL[1], 'en2cn', right);
    s.importBackup(next.exportBackup());
    s.importBackup(next.exportBackup());
    expect(append).toEqual([1, 1, 0]);
    s.finishLevel('L1', 2, true);
    s.improveBest('L1', 3);
    s.improveBest('L1', 2);
    expect(s.levelStat('L1')).toEqual({ best: 3, plays: 1, wins: 1 });
  });
});
