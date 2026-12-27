import { describe, expect, it } from 'vitest';
import { LEVELS, PLANTS, SAMPLE_LEVEL } from '../src/level';
import { Battle } from '../src/sim';

const right = { first: 'correct', final: 'correct' } as const;
const wrong = { first: 'wrong', final: 'revealed' } as const;

describe('连续答题赚阳光', () => {
  it('开战后连续答题马上到账，可直接种植；无齐射、无答题数量上限', () => {
    const b = new Battle(SAMPLE_LEVEL, 'sun');
    expect(b.awardAnswer(right)).toBe(0);
    b.startWave();
    b.plantAt(1, 0, 'sprout');
    b.plantAt(0, 0, 'sprout');
    expect(b.sun).toBe(0);
    expect(b.awardAnswer(right)).toBe(25);
    expect(b.plantAt(2, 0, 'sprout')).toBe(false);
    expect(b.awardAnswer(right)).toBe(25);
    expect(b.plantAt(2, 0, 'sprout')).toBe(true);
    expect(b.awardAnswer(wrong)).toBe(0);
    expect(b.awardAnswer({ first: 'wrong', final: 'hinted' })).toBe(10);
    b.paused = true;
    expect(b.awardAnswer(right)).toBe(0);
    b.paused = false;
    for (let i = 0; i < 10; i++) b.awardAnswer(right);
    expect(b.sun).toBe(260);
    b.volley(1);
    expect(b.projectiles).toHaveLength(0);
  });

  it('不答题也会自动射击、清波，守波只结算一次且不赠送阳光', () => {
    const b = new Battle(SAMPLE_LEVEL, 'sun');
    b.plantAt(1, 0, 'sprout');
    b.startWave();
    for (let i = 0; i < 60 * 30 && !b.waveEnemiesCleared(); i++) b.update(1 / 60);
    expect(b.waveEnemiesCleared()).toBe(true);
    expect(b.kills).toBe(3);
    expect(b.mowersUsed).toBe(0);
    expect(b.checkWaveClear()).toBe(0);
    b.checkWaveClear();
    expect(b.events.filter((e) => e.type === 'waveClear')).toHaveLength(1);
    expect(b.sun).toBe(50);
    b.advanceWave();
    expect(b.phase).toBe('preview');
    expect(b.awardAnswer(right)).toBe(0);
  });

  it('阳光铃继续产出', () => {
    const b = new Battle(LEVELS[3], 'sun');
    b.plantAt(0, 0, 'bloom');
    b.startWave();
    const sun = b.sun;
    for (let i = 0; i < 361; i++) b.update(1 / 60);
    expect(b.sun).toBe(sun + 15);
  });

  it('空场会被突破，失败后作答无效', () => {
    const b = new Battle(SAMPLE_LEVEL, 'sun');
    for (let wave = 0; wave < SAMPLE_LEVEL.waves.length; wave++) {
      b.startWave();
      while (b.phase === 'running' && b.waveTime < 60 && !b.waveEnemiesCleared()) b.update(1 / 60);
      if (b.phase === 'lost') break;
      expect(b.waveEnemiesCleared()).toBe(true);
      b.advanceWave();
    }
    expect(b.phase).toBe('lost');
    expect(b.awardAnswer(right)).toBe(0);
  });

  it('默认仍为经典模式，沿用答题奖励和齐射', () => {
    const b = new Battle(SAMPLE_LEVEL);
    expect(b.mode).toBe('classic');
    b.startWave();
    expect(b.awardAnswer(right)).toBe(25);
    expect(b.sun).toBe(SAMPLE_LEVEL.startSun + 25);
    b.volley(1);
    expect(b.projectiles).toHaveLength(1);
  });

  it.each(LEVELS)('$id $name 每 4 秒答一题，每 4 题错 1 题，可连续守完三波', (level) => {
    const b = new Battle(level, 'sun');
    let frame = 0;
    let attempts = 0;
    for (const wave of level.waves) {
      // 优先来敌路线，每路一株，再补第二列。只用开局和作答所得的阳光。
      const lanes = new Set(wave.spawns.map((s) => s.row));
      for (let r = 0; r < level.rows; r++) lanes.add(r);
      const deploy = () => {
        for (let col = 0; col < 4; col++) {
          for (const row of lanes) {
            if (b.sun < PLANTS.sprout.cost) return;
            b.plantAt(row, col, 'sprout');
          }
        }
      };
      b.startWave();
      deploy();
      while (b.phase === 'running' && b.waveTime < 60 && !b.waveEnemiesCleared()) {
        b.update(1 / 60);
        if (++frame % (4 * 60) === 0) {
          b.awardAnswer(++attempts % 4 === 0 ? wrong : right);
          deploy();
        }
      }
      expect(b.waveEnemiesCleared()).toBe(true);
      expect(b.checkWaveClear()).toBe(0);
      b.advanceWave();
    }
    expect(b.phase).toBe('won');
    expect(b.awardAnswer(right)).toBe(0);
  });
});
