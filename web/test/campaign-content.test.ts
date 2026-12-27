import { describe, expect, it, vi, afterEach } from 'vitest';
import example from '../public/course.example.json';
import { parseCourse } from '../src/course';
import { Store } from '../src/store';
import { battleBank, dailyPlan, source } from '../src/campaign';
import { drawWords, LEVELS } from '../src/level';
import { Rng } from '../src/rng';
import { SunQuestions } from '../src/sunQuestions';
import { QuestionDirector } from '../src/quiz';
import { parseOldBank } from '../src/words';

const course = parseCourse(example);
const correct = { first: 'correct', final: 'correct' } as const;

describe('单元战役', () => {
  it('切换单元后两种模式所有关卡都用所选词包，内置脚本仍保持原状', () => {
    const store = new Store();
    store.importCourse(course);
    for (const [n, u] of course.units.entries()) {
      store.selectCampaign('unit:' + n);
      expect(source(store.raw).name).toContain(u.unit);
      LEVELS.forEach((level, i) => {
        const words = battleBank(store.raw, i);
        const pool = drawWords({ ...level, words }, new Rng(i + 1));
        const director = new QuestionDirector(pool, pool, new Rng(i + 1));
        const live = new SunQuestions(pool, words, new Rng(i + 1));
        expect(
          director
            .plan(level.waves)
            .flat()
            .every((t) => u.words.some((w) => w.id === t.word.id)),
        ).toBe(true);
        for (let j = 0; j < 12; j++) {
          const q = live.next();
          expect(u.words).toContainEqual(q.word);
          expect(new Set(q.options).size).toBe(4);
        }
      });
    }
    store.selectCampaign('builtin');
    expect(battleBank(store.raw, 0)).toEqual(LEVELS[0].words);
    expect(battleBank(store.raw, 0)[0].id).toBe('book');
  });
  it('短四级词表保留目标，补足后不出现同形或同义的干扰项', () => {
    const s = new Store();
    const words = [
      { en: 'pen', cn: '围栏' },
      { en: 'satchel', cn: '书包' },
    ];
    s.importOldBank(parseOldBank({ levels: { 1: words, 2: words, 3: words, 4: words } }));
    s.selectCampaign('legacy:2');
    const bank = battleBank(s.raw, 0);
    expect(bank).toHaveLength(6);
    expect(bank.map((w) => w.id)).toContain('pen:围栏');
    expect(bank.map((w) => w.id)).not.toContain('pen');
    expect(bank.map((w) => w.id)).not.toContain('bag');
    expect(dailyPlan(s).goal).toBe(2);
    expect(dailyPlan(s).tasks).toHaveLength(2);
  });
});
describe('每日练习', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it('优先逾期，错后再做不重复算个数，导出重入接续，换日重置', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 28, 12));
    const s = new Store();
    s.importCourse(course);
    s.selectCampaign('unit:0');
    const w = course.units[0].words[6];
    s.record(w, 'spell', { first: 'wrong', final: 'revealed' });
    vi.setSystemTime(new Date(2026, 2, 1, 12));
    expect(dailyPlan(s).tasks[0]).toMatchObject({ word: w, type: 'spell' });
    s.record(w, 'spell', { first: 'wrong', final: 'revealed' }, { mode: 'daily' });
    s.record(w, 'en2cn', correct, { mode: 'daily' });
    const back = new Store();
    expect(back.importBackup(s.exportBackup()).ok).toBe(true);
    const plan = dailyPlan(back);
    expect(plan.count).toBe(1);
    expect(plan.tasks).toHaveLength(7);
    expect(plan.tasks.map((t) => t.word.id)).not.toContain(w.id);
    for (const item of plan.tasks) back.record(item.word, item.type, correct, { mode: 'daily' });
    expect(dailyPlan(back).tasks).toHaveLength(0);
    vi.setSystemTime(new Date(2026, 2, 2, 12));
    expect(dailyPlan(back).count).toBe(0);
    expect(dailyPlan(back).tasks).toHaveLength(8);
  });
});
