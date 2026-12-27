import { describe, expect, it } from 'vitest';
import { LEVELS, ZOMBIES } from '../src/level';
import { Battle } from '../src/sim';
import type { SpawnItem } from '../src/types';

const frames = (b: Battle, n: number) => {
  for (let i = 0; i < n; i++) b.update(1 / 60);
};

function lane(spawns: SpawnItem[], budget = 125) {
  const level = structuredClone(LEVELS[8]);
  level.startSun = budget;
  level.waves[0].spawns = spawns.map((s) => ({ ...s, row: 0 }));
  return new Battle(level);
}

const spawn = (kind: SpawnItem['kind'], t = 0): SpawnItem => ({ kind, row: 0, t });

/** 只抽出一条原版来敌路线，排除不同路线失守、答题和齐射的影响。 */
function replay(
  spawns: SpawnItem[],
  build: 'double' | 'frost' | 'solar' | 'bloom',
  shield: boolean,
) {
  const b = lane(spawns, shield ? 125 : 100);
  expect(b.plantAt(0, 0, 'sprout')).toBe(true);
  if (build === 'double') expect(b.plantAt(0, 1, 'sprout')).toBe(true);
  if (build === 'frost') {
    expect(b.plantAt(0, 1, 'slow')).toBe(true);
    expect(b.fuse(0, 0)).toBe(true);
  }
  if (shield) expect(b.plantAt(0, 4, 'wall')).toBe(true);
  if (build === 'solar' || build === 'bloom') {
    expect(b.plantAt(0, 3, 'bloom')).toBe(true);
    if (build === 'solar') expect(b.fuse(0, 4)).toBe(true);
  }
  expect(b.sun).toBe(0);
  b.startWave();
  let nearest = Infinity;
  let nearestArmor = Infinity;
  while (!b.waveEnemiesCleared() && b.phase === 'running' && b.time < 90) {
    b.update(1 / 60);
    nearest = Math.min(nearest, b.laneDanger()[0] ?? Infinity);
    for (const z of b.zombies)
      if (z.state !== 'dying' && (z.def.kind === 'armor' || z.def.boss))
        nearestArmor = Math.min(nearestArmor, z.x);
  }
  expect(b.waveEnemiesCleared()).toBe(true);
  return {
    build,
    planes: b.mowersUsed,
    sun: b.sun,
    seconds: Number(b.time.toFixed(1)),
    closest: Math.round(nearest),
    armor: Math.round(nearestArmor),
    eaten: b.events.filter((e) => e.type === 'plantEaten').length,
  };
}

describe('章节战术', () => {
  it('每章末关只有一名首领，生命与破阵伤害逐章递增', () => {
    const bosses = LEVELS.flatMap((l) =>
      l.waves.flatMap((w, wave) =>
        w.spawns.filter((s) => ZOMBIES[s.kind].boss).map((s) => [l.id, wave, s.kind]),
      ),
    );
    expect(bosses).toEqual([
      ['L3', 2, 'seal'],
      ['L6', 2, 'binder'],
      ['L9', 2, 'atlas'],
    ]);
    for (const [a, b] of [
      ['seal', 'binder'],
      ['binder', 'atlas'],
    ]) {
      expect(ZOMBIES[a].hp).toBeLessThan(ZOMBIES[b].hp);
      expect(ZOMBIES[a].eatDps).toBeLessThan(ZOMBIES[b].eatDps);
    }
  });

  it('折纸燕入场双速，受减速时退出快飞', () => {
    const b = lane([spawn('fold')]);
    b.startWave();
    frames(b, 1);
    const z = b.zombies[0];
    const x = z.x;
    frames(b, 60);
    expect(x - z.x).toBeCloseTo(2 * z.def.speed);
    z.slowUntil = b.time + 2;
    frames(b, 60);
    expect(x - z.x).toBeCloseTo(2.5 * z.def.speed);
  });

  it('半血首领冲刺，减速压制冲刺，金甲豆抵消一半啃食伤害', () => {
    const b = lane([spawn('atlas')]);
    expect(b.plantAt(0, 5, 'wall')).toBe(true);
    expect(b.plantAt(0, 6, 'bloom')).toBe(true);
    expect(b.fuse(0, 5)).toBe(true);
    b.startWave();
    frames(b, 1);
    const z = b.zombies[0];
    z.hp = 9;
    const x = z.x;
    frames(b, 60);
    expect(z.enraged).toBe(true);
    expect(x - z.x).toBeCloseTo(1.5 * z.def.speed);
    z.slowUntil = b.time + 2;
    frames(b, 60);
    expect(z.enraged).toBe(false);
    expect(x - z.x).toBeCloseTo(2 * z.def.speed);
    while (z.state === 'walk' && b.time < 20) frames(b, 1);
    expect(z.state).toBe('eat');
    const hp = b.plants[0].hp;
    frames(b, 60);
    expect(hp - b.plants[0].hp).toBeCloseTo(z.def.eatDps / 2);
  });

  it('同一路第二次突破，明确返回失败路线；学习奖励只加一次', () => {
    const b = new Battle(LEVELS[0], 'classic', 25);
    expect(b.sun).toBe(LEVELS[0].startSun + 25);
    expect(b.breachRow).toBeNull();
    for (const wave of b.level.waves) {
      b.startWave();
      while (b.phase === 'running' && !b.waveEnemiesCleared() && b.waveTime < 90) frames(b, 1);
      if (b.phase === 'lost') break;
      expect(b.sun).toBe(125);
      b.advanceWave();
    }
    expect(b.phase).toBe('lost');
    expect(b.breachRow).toBe(1);
  });

  it('第五关首波第二路，等价霜芽把铁盔挡得更远，双芽清波更快', () => {
    const spawns = LEVELS[4].waves[0].spawns.filter((s) => s.row === 1);
    const double = replay(spawns, 'double', false);
    const frost = replay(spawns, 'frost', false);
    console.log('L5 第二路，100 阳光', double, frost);
    expect(frost.armor).toBeGreaterThan(double.armor);
    expect(double.seconds).toBeLessThan(frost.seconds);
  });

  it('第六关尾波首路，攻击芽搭配金甲豆比未融合产出更多', () => {
    const spawns = LEVELS[5].waves[2].spawns.filter((s) => s.row === 0);
    const bloom = replay(spawns, 'bloom', true);
    const solar = replay(spawns, 'solar', true);
    console.log('L6 第一路，125 阳光', bloom, solar);
    expect(solar.sun).toBeGreaterThan(bloom.sun);
    expect(solar.planes).toBe(0);
  });

  it('第九关尾波中路，三种等价布阵对比推进、损耗和储备', () => {
    const spawns = LEVELS[8].waves[2].spawns.filter((s) => s.row === 2);
    const double = replay(spawns, 'double', true);
    const frost = replay(spawns, 'frost', true);
    const solar = replay(spawns, 'solar', true);
    console.log('L9 第三路，125 阳光', double, frost, solar);
    expect(frost.planes).toBe(0);
    expect(frost.closest).toBeGreaterThan(double.closest);
    expect(solar.sun).toBeGreaterThan(double.sun);
  });
});
