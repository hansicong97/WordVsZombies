import { it, expect } from 'vitest';
import { Battle } from '../src/sim';
import { Relocation } from '../src/strategy';
import { LEVELS } from '../src/level';

it('只有布阵变化才重新计算融合候选，撤销、移栽、被吃、波次解锁均重新评估', () => {
  const b = new Battle(LEVELS[4]);
  expect(b.fusionPairs()).toHaveLength(0);
  expect(b.plantAt(0, 0, 'sprout')).toBe(true);
  expect(b.plantAt(0, 1, 'slow')).toBe(true);
  const candidates = b.fusionPairs();
  expect(candidates).toHaveLength(1);
  expect(b.fusionPairs()).toBe(candidates);
  expect(b.fuse(0, 0)).toBe(true);
  expect(b.fusionPairs()).toHaveLength(0);
  expect(b.undo()).toBe(true);
  expect(b.fusionPairs()).toHaveLength(1);
  b.startWave();
  const move = new Relocation(b);
  expect(move.select(b.plants[0])).toBe(true);
  expect(move.move(1, 2)).toBe(true);
  expect(b.fusionPairs()).toHaveLength(0);
  const next = new Battle(LEVELS[0]);
  next.startWave();
  next.advanceWave();
  expect(next.plantAt(0, 7, 'sprout')).toBe(true);
  expect(next.plantAt(0, 8, 'slow')).toBe(true);
  expect(next.fusionPairs()).toHaveLength(0);
  next.startWave();
  next.advanceWave();
  expect(next.fusionPairs()).toHaveLength(1);
  next.startWave();
  next.plants[1].hp = 0.1; // 残血的前排减速草会在墨水怪第一次啃食时枯萎
  for (let i = 0; i < 3600 && !next.plants.some((p) => p.dying); i++) next.update(1 / 60);
  expect(next.plants.some((p) => p.dying)).toBe(true);
  expect(next.fusionPairs()).toHaveLength(0);
});
