import { afterEach, describe, expect, it, vi } from 'vitest';
import { garden, Relocation, defeatTip } from '../src/strategy';
import { ALL, LEVELS } from '../src/level';
import { Battle } from '../src/sim';
import { Store } from '../src/store';

const correct = { first: 'correct', final: 'correct' } as const;
describe('跨日学习成长与临场布阵', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it('按曾稳定掌握的词义解锁，失误仍保留，反复导入不叠加', () => {
    vi.useFakeTimers();
    const store = new Store();
    const days = [1, 2, 5];
    for (const d of days) {
      vi.setSystemTime(new Date(2026, 0, d, 12));
      for (const [i, w] of ALL.slice(0, 20).entries()) {
        store.record(w, 'en2cn', correct);
        expect(garden(store.raw).sun).toBe(d !== 5 || i < 2 ? 0 : i < 9 ? 10 : i < 19 ? 15 : 25);
      }
    }
    store.record(ALL[0], 'cn2en', { first: 'wrong', final: 'revealed' });
    expect(store.mastered(ALL[0], 'sense')).toBe(false);
    const backup = store.exportBackup();
    expect(store.importBackup(backup).ok).toBe(true);
    expect(store.importBackup(backup).ok).toBe(true);
    expect(garden(store.raw)).toMatchObject({ count: 20, sun: 25 });
    expect(new Battle(LEVELS[0], 'classic', garden(store.raw).sun).sun).toBe(125);
  });
  it('每波可移栽一次，目标必须为空，保持耐久、生产时间和阳光', () => {
    const b = new Battle(LEVELS[3]);
    const move = new Relocation(b);
    expect(b.plantAt(0, 0, 'bloom')).toBe(true);
    expect(b.plantAt(0, 1, 'sprout')).toBe(true);
    const p = b.plants[0];
    expect(move.select(p)).toBe(false);
    b.startWave();
    for (let i = 0; i < 180; i++) b.update(1 / 60);
    p.hp -= 1;
    const { hp, fireTimer } = p,
      { sun } = b;
    expect(move.select(p)).toBe(true);
    expect(move.move(0, 1)).toBe(false);
    expect(move.move(0, -1)).toBe(false);
    expect(move.move(2, 1)).toBe(true);
    expect(p).toMatchObject({ row: 2, col: 1, hp, fireTimer });
    expect(b.sun).toBe(sun);
    expect(move.select(b.plants[1])).toBe(false);
    b.advanceWave();
    b.startWave();
    expect(move.select(p)).toBe(true);
  });
  it('被啃时禁止移栽，失败原因读出真实波次和路线', () => {
    const b = new Battle(LEVELS[0]);
    const move = new Relocation(b);
    expect(b.plantAt(1, 7, 'wall')).toBe(true);
    b.startWave();
    for (let i = 0; i < 540; i++) b.update(1 / 60);
    expect(b.zombies[0].state).toBe('eat');
    expect(move.select(b.plants[0])).toBe(false);
    expect(defeatTip(b)).toBe('');
    for (let wave = 0; wave < 3 && b.phase !== 'lost'; wave++) {
      for (let i = 0; i < 3600 && !b.waveEnemiesCleared(); i++) b.update(1 / 60);
      if (b.phase === 'lost') break;
      b.advanceWave();
      b.startWave();
    }
    expect(b.phase).toBe('lost');
    const event = b.events.find((e) => e.type === 'breach')!;
    expect(event).toBeDefined();
    expect(defeatTip(b)).toContain('第 ' + (event.row + 1) + ' 路');
    expect(defeatTip(b)).toContain('攻击芽');
  });
});
