/** 无头回归测试：战斗规则、词库校验、学习记录与错词复现（对应旧 smoke_test 的核心场景）。 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { Battle } from '../src/sim';
import { SAMPLE_LEVEL, PLANTS, ZOMBIES } from '../src/level';
import { validateOldBank, parseOldBank, makeOptions, makeCards, pickRoundWords, builtinBank } from '../src/words';
import { QuestionDirector } from '../src/quiz';
import { Rng } from '../src/rng';
import { Store, addDays, today, parseLegacySave } from '../src/store';
import { SAMPLE_WORDS } from '../src/words';
import type { WordPair } from '../src/types';

const ALL: WordPair[] = Object.keys(builtinBank())
  .sort()
  .flatMap((k) => builtinBank()[Number(k)]);

function levelWith(rows: number) {
  return { ...SAMPLE_LEVEL, rows };
}

function advance(b: Battle, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 60); i++) b.update(1 / 60);
}

// ---------------------------------------------------------------- 词库
describe('词库', () => {
  it('内置 60 词，每级 15 个', () => {
    const bank = builtinBank();
    expect(Object.keys(bank).length).toBe(4);
    for (const k of [1, 2, 3, 4]) expect(bank[k].length).toBe(15);
  });

  it('旧 words.json 校验：合法通过，非法拒绝', () => {
    const ok = { levels: { 1: [{ en: 'book', cn: '书' }], 2: [{ en: 'pen', cn: '笔' }], 3: [{ en: 'desk', cn: '桌子' }], 4: [{ en: 'egg', cn: '蛋' }] } };
    expect(validateOldBank(ok)).toBeNull();
    const bank = parseOldBank(ok as never);
    expect(bank[1][0].en).toBe('book');

    expect(validateOldBank({ levels: {} })).toContain('缺少');
    expect(validateOldBank(null)).toContain('顶层');
    expect(validateOldBank({ levels: { 1: [{ en: 'a', cn: '啊' }, { en: 'a', cn: '呀' }], 2: [], 3: [], 4: [] } })).toContain('英文重复');
    expect(validateOldBank({ levels: { 1: [{ en: 'ok1', cn: '好' }], 2: [{ en: 'not ok!', cn: '好' }], 3: [], 4: [] } })).toContain('英文词不合法');
  });

  it('选择题选项含正确答案且 4 个不重复', () => {
    const rng = new Rng(42);
    for (let i = 0; i < 20; i++) {
      const w = ALL[i % ALL.length];
      const opts = makeOptions(w.cn, SAMPLE_WORDS, 'cn', rng, ALL);
      expect(opts.length).toBe(4);
      expect(new Set(opts).size).toBe(4);
      expect(opts).toContain(w.cn);
    }
  });

  it('字母卡含全部正确字母，10 张内', () => {
    const rng = new Rng(7);
    for (const w of ['pen', 'eraser', 'ruler']) {
      const cards = makeCards(w, rng);
      expect(cards.length).toBeLessThanOrEqual(10);
      const need = w.split('');
      for (const c of need) expect(cards).toContain(c);
    }
  });

  it('每局抽 6 词，8 词内', () => {
    const rng = new Rng(3);
    for (let i = 0; i < 10; i++) {
      const picked = pickRoundWords(rng);
      expect(picked.length).toBe(6);
      expect(new Set(picked.map((p) => p.id)).size).toBe(6);
      for (const p of picked) expect(SAMPLE_WORDS.some((s) => s.id === p.id)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------- 战斗规则
describe('战斗规则', () => {
  it('种植扣阳光、占用格子、重复种拒绝', () => {
    const b = new Battle(levelWith(3));
    b.startWave();
    expect(b.sun).toBe(100);
    expect(b.plantAt(1, 2, 'sprout')).toBe(true);
    expect(b.sun).toBe(50);
    expect(b.plantAt(1, 2, 'wall')).toBe(false);
    expect(b.plantAt(0, 0, 'sprout')).toBe(true);
    expect(b.sun).toBe(0);
    expect(b.plantAt(2, 0, 'wall')).toBe(false); // 阳光不够
  });

  it('未解锁植物拒绝种植', () => {
    const b = new Battle(levelWith(3));
    b.startWave();
    expect(b.plantAt(0, 0, 'slow')).toBe(false); // 第 1 波未解锁
    expect(b.plantAt(0, 0, 'frost')).toBe(false); // 只能融合
  });

  it('固定来敌序列：按波时间出怪、走路、被击杀', () => {
    const b = new Battle(levelWith(3));
    b.startWave();
    // 波 1 第一个怪 3 秒出现在 row1
    advance(b, 2.9);
    expect(b.zombies.length).toBe(0);
    advance(b, 0.2);
    expect(b.zombies.length).toBe(1);
    expect(b.zombies[0].row).toBe(1);
    expect(b.zombies[0].def.kind).toBe('walker');
    // 走动 10 秒（无敌植物）位置左移
    const x0 = b.zombies[0].x;
    advance(b, 10);
    expect(b.zombies[0].x).toBeLessThan(x0);
  });

  it('攻击芽自动射击并击倒敌人', () => {
    const b = new Battle(levelWith(3));
    b.startWave();
    b.plantAt(1, 1, 'sprout');
    advance(b, 4);
    expect(b.projectiles.length + b.kills).toBeGreaterThan(0);
    const before = b.zombies.length;
    advance(b, 20);
    expect(b.kills).toBeGreaterThanOrEqual(before);
  });

  it('敌人啃食植物、植物枯萎、可补种', () => {
    const b = new Battle(levelWith(3));
    b.startWave();
    expect(b.plantAt(1, 7, 'wall')).toBe(true);
    advance(b, 9);
    expect(b.zombies[0].state).toBe('eat');
    expect(b.plants[0].hp).toBeLessThan(PLANTS.wall.hp);
    advance(b, 10);
    expect(b.plants).toHaveLength(0);
    expect(b.plantAt(1, 7, 'wall')).toBe(true);
  });

  it('齐射：有射手全部追加一发；无射手由小屋支援', () => {
    const b = new Battle(levelWith(3));
    b.startWave();
    b.volley(0); // 空路：小屋支援
    expect(b.projectiles.length).toBe(1);
    b.plantAt(1, 1, 'sprout');
    b.plantAt(1, 3, 'sprout');
    b.volley(1);
    expect(b.projectiles.length).toBe(3); // 1 小屋 + 2 射手
  });

  it('融合：相邻攻击芽+减速草 → 霜芽，腾出一格', () => {
    const b = new Battle(levelWith(3));
    b.startWave();
    // 推进到第 3 波解锁 frost 配方（waveIndex=2）
    b.waveIndex = 2; b.phase = 'preview';
    b.startWave();
    b.sun = 200;
    b.plantAt(1, 2, 'sprout');
    b.plantAt(1, 3, 'slow');
    expect(b.fusionPairs().length).toBe(1);
    expect(b.fuse(1, 2)).toBe(true);
    expect(b.plants.length).toBe(1);
    expect(b.plants[0].def.kind).toBe('frost');
  });

  it('纸飞机只救场一次，飞离后同路再次突破判负', () => {
    const level = structuredClone(SAMPLE_LEVEL);
    // 原版第一波的三个怪都在纸飞机覆盖范围内。等飞机飞离后再放一个。
    level.waves[0].spawns.push({ row: 1, kind: 'walker', t: 32 });
    const b = new Battle(level);
    b.startWave();
    advance(b, 31);
    expect(b.mowers[1].state).toBe('used');
    expect(b.kills).toBe(3);
    advance(b, 30);
    expect(b.phase).toBe('lost');
    expect(b.events).toContainEqual({ type: 'breach', row: 1 });
    expect(b.mowersUsed).toBe(1);
  });

  it('第三波霜芽真正命中后，同一秒只走普通攻击芽对照组的一半', () => {
    const distance = (frost: boolean) => {
      const b = new Battle(SAMPLE_LEVEL);
      b.waveIndex = 2;
      expect(b.plantAt(0, 2, 'sprout')).toBe(true);
      if (frost) {
        expect(b.plantAt(0, 3, 'slow')).toBe(true);
        expect(b.fuse(0, 2)).toBe(true);
      }
      b.startWave();
      advance(b, 2.6);
      const z = b.zombies.find((z) => z.row === 0)!;
      expect(z.def.kind).toBe('walker');
      expect(b.events.some((e) => e.type === 'hit' && e.row === 0)).toBe(true);
      expect(z.slowUntil > b.time).toBe(frost);
      const x = z.x;
      advance(b, 1);
      expect(z.state).toBe('walk');
      return x - z.x;
    };
    const normal = distance(false);
    expect(normal).toBeCloseTo(ZOMBIES.walker.speed);
    expect(distance(true)).toBeCloseTo(normal / 2);
  });

  it('守完一波补 50 阳光', () => {
    const b = new Battle(levelWith(3));
    b.startWave();
    b.sun = 500;
    b.plantAt(1, 1, 'sprout');
    b.plantAt(0, 1, 'sprout');
    b.plantAt(2, 1, 'sprout');
    advance(b, 60);
    expect(b.kills).toBeGreaterThanOrEqual(3);
    const sunBefore = b.sun;
    expect(b.checkWaveClear()).toBe(50);
    expect(b.sun).toBe(sunBefore + 50);
  });

  it('波次推进：三波打完进入 won', () => {
    const b = new Battle(levelWith(3));
    for (let w = 0; w < 3; w++) {
      b.startWave();
      b.sun = 900;
      b.plantAt(0, 1, 'sprout');
      b.plantAt(1, 1, 'sprout');
      b.plantAt(2, 1, 'sprout');
      b.plantAt(0, 2, 'sprout');
      b.plantAt(1, 2, 'sprout');
      b.plantAt(2, 2, 'sprout');
      advance(b, 60);
      if (b.phase !== 'running') break;
      b.checkWaveClear();
      b.advanceWave();
    }
    expect(b.phase).toBe('won');
  });
});

// ---------------------------------------------------------------- 学习记录
describe('学习记录', () => {
  afterEach(() => { vi.useRealTimers(); });
  it('独立答对记 firstCorrect；提示后纠正不记', () => {
    const s = new Store();
    const w = SAMPLE_WORDS[0];
    s.record(w, 'en2cn', { first: 'correct', final: 'correct' });
    const rec = s.raw.records[w.id];
    expect(rec.sense.firstCorrect).toBe(1);
    expect(rec.sense.attempts).toBe(1);
    s.record(w, 'en2cn', { first: 'wrong', final: 'hinted' });
    expect(rec.sense.firstCorrect).toBe(1);
    expect(rec.sense.attempts).toBe(2);
  });

  it('同日反复作答不算跨日复测', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 12));
    const s = new Store();
    const w = SAMPLE_WORDS[1];
    s.record(w, 'spell', { first: 'correct', final: 'correct' });
    expect(s.mastered(w, 'spell')).toBe(false);
    s.record(w, 'spell', { first: 'correct', final: 'correct' });
    expect(s.mastered(w, 'spell')).toBe(false);
    vi.setSystemTime(new Date(2026, 0, 2, 12));
    s.record(w, 'spell', { first: 'correct', final: 'correct' });
    expect(s.mastered(w, 'spell')).toBe(false);
    vi.setSystemTime(new Date(2026, 0, 5, 12));
    s.record(w, 'spell', { first: 'correct', final: 'correct' });
    expect(s.mastered(w, 'spell')).toBe(true);
    expect(s.raw.records[w.id].spell.nextDue).toBe(addDays(today(), 7));
  });

  it('到期复习：错词在到期日出现在列表', () => {
    const s = new Store();
    const w = SAMPLE_WORDS[2];
    s.record(w, 'en2cn', { first: 'wrong', final: 'revealed' });
    const review = s.todayReview(ALL);
    expect(review.some((x) => x.id === w.id)).toBe(true);
  });

  it('词卡状态：只答对词义时显示拼写待练', () => {
    const s = new Store();
    const w = SAMPLE_WORDS[3];
    s.raw.records[w.id] = { en: w.en, cn: w.cn, sense: { attempts: 3, firstCorrect: 3, correctDays: ['2026-01-01', '2026-01-02'], lastDay: today(), lastFinal: 'correct', nextDue: today(), streak: 3 }, spell: { attempts: 1, firstCorrect: 0, correctDays: [], lastDay: today(), lastFinal: 'wrong', nextDue: today(), streak: 0 } };
    const st = s.wordStatus(w);
    expect(st.sense).toBe('mastered');
    expect(st.spell).toBe('due');
  });

  it('备份导出合并：同词取较优记录', () => {
    const s = new Store();
    const w = SAMPLE_WORDS[4];
    s.record(w, 'en2cn', { first: 'correct', final: 'correct' });
    const backup = s.exportBackup();
    const s2 = new Store();
    expect(s2.importBackup(backup).ok).toBe(true);
    expect(s2.raw.records[w.id].sense.firstCorrect).toBe(1);
    expect(s2.importBackup('not json').ok).toBe(false);
  });

  it('旧 save.json 解析与边界', () => {
    expect(parseLegacySave({ unlocked: 3, mode: 'spell' })).toEqual({ unlocked: 3, mode: 'spell' });
    expect(parseLegacySave({ unlocked: 99 })).toEqual({ unlocked: 4, mode: 'choice' });
    expect(parseLegacySave({ unlocked: -2 })).toEqual({ unlocked: 1, mode: 'choice' });
    expect(parseLegacySave('x')).toBeNull();
  });
});

// ---------------------------------------------------------------- 错词复现
describe('错词换型复现', () => {
  it('首答出错的词登记后，第三波回收题位换题型', () => {
    const rng = new Rng(11);
    const round = pickRoundWords(rng);
    const director = new QuestionDirector(round, SAMPLE_WORDS, rng);
    const plan = director.plan(SAMPLE_LEVEL.waves);
    expect(plan.length).toBe(3);
    expect(plan[0].length).toBe(2);
    expect(plan[1].length).toBe(3);
    expect(plan[2].length).toBe(3);

    // eraser 在第一波识义题答错
    const eraser = round.find((w) => w.en === 'eraser') ?? round[0];
    director.noteWrong(eraser, 'en2cn');
    const recycled = director.takeRecycle();
    expect(recycled?.word.id).toBe(eraser.id);
    // 换成拼词题型
    expect(recycled?.failedType).toBe('en2cn');
    const q = director.buildWith(recycled!.word, 'spell', ALL);
    expect(q.type).toBe('spell');
    expect(q.cards.length).toBeGreaterThan(0);
    expect(q.word.cn).toBe(eraser.cn);
  });

  it('题不重复：每个词位词不同（无回收时）', () => {
    const rng = new Rng(23);
    const round = pickRoundWords(rng);
    const director = new QuestionDirector(round, SAMPLE_WORDS, rng);
    const plan = director.plan(SAMPLE_LEVEL.waves);
    const words = plan.flat().map((p) => p.word.id);
    expect(new Set(words).size).toBe(words.length);
  });
});

// ---------------------------------------------------------------- 数值表
describe('样板关数值', () => {
  it('植物与敌人定义完整', () => {
    expect(PLANTS.sprout.cost).toBe(50);
    expect(PLANTS.wall.cost).toBe(25);
    expect(PLANTS.slow.cost).toBe(50);
    expect(PLANTS.frost.cost).toBe(0);
    expect(ZOMBIES.runner.speed).toBeGreaterThan(ZOMBIES.walker.speed * 1.8);
  });

  it('三波各题位与敌人配置', () => {
    expect(SAMPLE_LEVEL.waves.length).toBe(3);
    expect(SAMPLE_LEVEL.words.length).toBe(8);
    for (const w of SAMPLE_LEVEL.waves) {
      expect(w.spawns.length).toBeGreaterThan(0);
      expect(w.questionSlots.length).toBeGreaterThan(0);
      expect(w.sunBonus).toBe(50);
    }
  });
});
