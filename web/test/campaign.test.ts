import { afterEach, describe, expect, it, vi } from 'vitest';
import example from '../../words.example.json';
import { validateOldBank } from '../src/words';
import { Battle, cellAt } from '../src/sim';
import { ALL, LEVELS, drawWords } from '../src/level';
import { Rng } from '../src/rng';
import { judge, QuestionDirector, reward } from '../src/quiz';
import { Store, validProfile, importKind } from '../src/store';
import { abilityOf, type WordPair } from '../src/types';

describe('战役', () => {
  it('关卡词池覆盖全部 60 词，路线与题位合法', () => {
    expect(LEVELS).toHaveLength(9);
    expect(new Set(LEVELS.flatMap((l) => l.words.map((w) => w.id)))).toEqual(
      new Set(ALL.map((w) => w.id)),
    );
    for (const l of LEVELS) {
      expect(new Set(l.words.map((w) => w.id)).size).toBe(8);
      expect(l.waves.flatMap((w) => w.questionSlots)).toHaveLength(8);
      for (const w of l.waves) {
        for (const s of w.spawns) expect(s.row >= 0 && s.row < l.rows).toBe(true);
        expect(w.spawns.map((s) => s.t)).toEqual(w.spawns.map((s) => s.t).sort((a, b) => a - b));
      }
    }
    expect(cellAt(200, 350, 3)).toBeNull();
  });
  it('换词后前六题精确匹配，错词隔题复现且更换能力', () => {
    for (const l of LEVELS) {
      const rng = new Rng(77),
        first = drawWords(l, rng);
      const pool = drawWords(
        l,
        rng,
        first.map((w) => w.id),
      );
      expect(pool.filter((w) => !first.includes(w))).toHaveLength(2);
      const d = new QuestionDirector(pool, pool, rng);
      const plan = d.plan(l.waves).flat();
      expect(plan.slice(0, 6).map((p) => p.word)).toEqual(pool);
      const last = plan[5];
      d.buildWith(last.word, last.type);
      d.noteWrong(last.word, last.type);
      const seventh = d.recall(plan[0]);
      expect(seventh.word).not.toBe(last.word);
      d.buildWith(seventh.word, seventh.type);
      const eighth = d.recall(plan[1]);
      expect(eighth.word).toBe(last.word);
      expect(abilityOf(eighth.type)).not.toBe(abilityOf(last.type));
    }
  });
  it('重玩优先抽未见词及到期词，换组仍会换入后备词', () => {
    const l = LEVELS[0];
    const fresh = l.words.slice(-2);
    const priority = (w: WordPair) => fresh.includes(w) ? 0 : w === l.words[0] ? 1 : 2;
    const pool = drawWords(l, new Rng(8), [], priority);
    expect(new Set(pool.slice(0, 2))).toEqual(new Set(fresh));
    expect(pool[2]).toBe(l.words[0]);
    expect(drawWords(l, new Rng(8), pool.map(w => w.id), priority)
      .filter(w => !pool.includes(w))).toHaveLength(2);
  });
  it('同形异义不能同时出现在正确答案和干扰项中', () => {
    const pen = ALL.find(w => w.id === 'pen')!;
    const other = { en:'Pen', cn:'围栏', id:'pen:围栏' };
    for(let i = 1; i < 20; i++){
      const director = new QuestionDirector([pen], [other, ...ALL.slice(0, 3)], new Rng(i));
      expect(director.buildWith(pen, 'en2cn').options).not.toContain('围栏');
      expect(director.buildWith(pen, 'cn2en').options).not.toContain('Pen');
    }
  });
  it('只有首答独立正确给 25，提示给 10，错答或揭示不给奖励', () => {
    const q = { word: ALL[0], type: 'spell' as const };
    expect(reward(judge(q, 'APPLE', false))).toBe(25);
    expect(reward(judge(q, 'apple', true))).toBe(10);
    expect(reward(judge(q, 'aplee', false))).toBe(0);
    expect(reward(judge(q, '', true))).toBe(0);
    const d = new QuestionDirector([ALL[0]], [ALL[0]], new Rng(9));
    expect(d.buildWith(ALL[0], 'cn2en').type).toBe('spell');
  });
  it('金甲豆融合、撤销、暂停及产出', () => {
    const b = new Battle(LEVELS[4]);
    expect(b.plantAt(1, 1, 'solar')).toBe(false);
    b.plantAt(1, 1, 'wall');
    b.plantAt(1, 2, 'bloom');
    const sun = b.sun;
    expect(b.fuse(1, 1)).toBe(true);
    expect(b.plants[0].def.kind).toBe('solar');
    b.undo();
    expect(b.plants.length).toBe(2);
    b.undo();
    expect(b.sun).toBe(sun + 50);
    b.plantAt(1, 2, 'bloom');
    b.fuse(1, 1);
    b.update(50);
    expect(b.sun).toBe(sun);
    b.startWave();
    expect(b.undo()).toBe(false);
    b.paused = true;
    b.update(7);
    expect(b.time).toBe(0);
    b.paused = false;
    for (let frame = 0; frame < 372; frame++) b.update(1 / 60);
    expect(b.sun).toBe(sun + 20);
  });
  // 每题按正常判题给阳光，按本波来敌顺序补射手，优先保护受压路线。
  it.each(LEVELS)('$id $name 能以实际起始阳光和独立答题补给通关', (l) => {
    const b = new Battle(l);
    for (const wave of l.waves) {
      const lanes = Array.from(new Set(wave.spawns.map((s) => s.row)));
      const deploy = () => {
        for (let c = 0; c < 4; c++) {
          for (const row of lanes) {
            if (!b.plants.some((p) => p.row === row && p.col === c && !p.dying)) {
              if (!b.plantAt(row, c, 'sprout')) return;
            }
          }
        }
      };
      deploy();
      b.startWave();
      let n = 0;
      for (let frame = 0; frame < 3600 && b.phase === 'running'; frame++) {
        b.update(1 / 60);
        if (
          n < wave.questionSlots.length &&
          (b.waveTime >= wave.questionSlots[n].t || b.waveEnemiesCleared())
        ) {
          expect(b.awardAnswer({ first: 'correct', final: 'correct' })).toBe(25);
          n++;
          deploy();
          const targets = b.laneDanger().map((x) => x ?? Infinity);
          b.volley(targets.indexOf(Math.min(...targets)));
        }
        if (n === wave.questionSlots.length && b.checkWaveClear()) {
          expect(b.checkWaveClear()).toBe(0);
          b.advanceWave();
          break;
        }
      }
      expect(b.phase).not.toBe('lost');
    }
    expect(b.phase).toBe('won');
  });
});

describe('学习记录兼容', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const w: WordPair = ALL[0],
    right = { first: 'correct', final: 'correct' } as const;
  it('不把从未练过的能力列为到期，同日重复不延长复习间隔', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 12));
    const s = new Store();
    s.record(w, 'spell', right);
    s.record(w, 'spell', right);
    expect(s.todayReview(ALL)).toEqual([]);
    vi.setSystemTime(new Date(2026, 0, 2, 12));
    expect(s.dueTypes(w)).toEqual(['spell']);
    s.record(w, 'spell', right);
    expect(s.mastered(w, 'spell')).toBe(false);
    vi.setSystemTime(new Date(2026, 0, 5, 12));
    expect(s.dueTypes(w)).toEqual(['spell']);
    vi.setSystemTime(new Date(2026, 0, 8, 12));
    expect(s.recent()).toHaveLength(1);
  });
  it('旧 v1 保留成绩和学习数据，重复导入备份不会重复计数', () => {
    const seed = new Store();
    seed.finishLevel('L1', 3, true);
    seed.record(w, 'spell', right);
    delete seed.raw.history;
    let saved = seed.exportBackup();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (k === 'wvz-web-v1' ? saved : null),
      setItem: (_: string, s: string) => (saved = s),
    });
    const s = new Store();
    expect(s.levelStat('L1')?.wins).toBe(1);
    expect(s.recent()).toHaveLength(0);
    s.record(w, 'spell', right);
    const backup = s.exportBackup();
    s.importBackup(backup);
    s.importBackup(backup);
    expect(s.raw.records[w.id].spell.attempts).toBe(2);
    expect(s.levelStat('L1')?.plays).toBe(1);
    expect(s.recent()).toHaveLength(1);
    expect(new Store().recent()).toHaveLength(1);
  });
  it('实际四级示例词表和桌面存档的版本号与 Web 相同，按内容识别', () => {
    expect(importKind(example)).toBe('bank');
    expect(validateOldBank(example)).toBeNull();
    expect(importKind({ version: 1, unlocked: 3, mode: 'spell' })).toBe('legacy');
    expect(importKind(JSON.parse(new Store().exportBackup()))).toBe('backup');
  });
  it('异常备份整体拒绝，损坏的浏览器进度不覆盖', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => '{', setItem });
    const s = new Store();
    s.record(w, 'spell', right);
    expect(setItem).not.toHaveBeenCalled();
    const bad = JSON.parse(s.exportBackup());
    bad.records.pear = {};
    expect(validProfile(bad)).toBe(false);
    expect(s.importBackup(JSON.stringify(bad)).ok).toBe(false);
    expect(s.raw.records.pear).toBeUndefined();
  });
});
