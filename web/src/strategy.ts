import type { Profile } from './learning';
import { type Battle, type Plant, cellCenter, CELL_W } from './sim';

// 解锁后保留。用可重放的首次掌握日推导，反复导入不会叠加奖励。
export function garden(data: Profile) {
  const count = Object.values(data.records).filter(
    (w) => w.sense.masteredAt || w.spell.masteredAt,
  ).length;
  const steps = [
    { at: 0, name: '小新芽', sun: 0 },
    { at: 3, name: '晨露苗', sun: 10 },
    { at: 10, name: '向阳花', sun: 15 },
    { at: 20, name: '守护树', sun: 25 },
  ];
  const tier = steps.filter((s) => count >= s.at).length - 1;
  return { count, ...steps[tier], next: steps[tier + 1] };
}

/** 每波一次。保留生产进度、耐久和冷却，不能借移栽让正在啃食的怪物脱离。 */
export class Relocation {
  private usedWave = -1;
  selected?: Plant;
  constructor(private b: Battle) {}
  get available() {
    return this.b.phase === 'running' && !this.b.paused && this.b.waveIndex !== this.usedWave;
  }
  private ready(plant: Plant) {
    return (
      this.available &&
      this.b.plants.includes(plant) &&
      !plant.dying &&
      !this.b.zombies.some((z) => z.state === 'eat' && z.eatTarget === plant)
    );
  }
  select(plant: Plant) {
    if (!this.ready(plant)) return false;
    this.selected = plant;
    return true;
  }
  move(row: number, col: number) {
    const p = this.selected;
    if (
      !p ||
      !this.ready(p) ||
      !Number.isInteger(row) ||
      !Number.isInteger(col) ||
      row < 0 ||
      row >= this.b.level.rows ||
      col < 0 ||
      col >= this.b.level.cols ||
      this.b.plants.some((q) => !q.dying && q.row === row && q.col === col) ||
      this.b.zombies.some(
        (z) =>
          z.state !== 'dying' &&
          z.row === row &&
          Math.abs(z.x - cellCenter(row, col)[0]) < CELL_W / 2,
      )
    )
      return false;
    this.b.invalidateFormation();
    p.row = row;
    p.col = col;
    this.usedWave = this.b.waveIndex;
    this.b.events.push({ type: 'plant', row, col });
    this.selected = undefined;
    return true;
  }
}

export function defeatTip(b: Battle) {
  const row = b.breachRow;
  if (row === null) return '';
  const lane = b.plants.filter((p) => !p.dying && p.row === row);
  const enemy = b.zombies
    .filter((z) => z.row === row && z.state !== 'dying')
    .sort((a, b) => a.x - b.x)[0];
  const cause = `第 ${b.waveIndex + 1} 波，${enemy?.def.name ?? '怪物'}突破了第 ${row + 1} 路。`;
  if (!lane.some((p) => p.def.kind === 'sprout' || p.def.kind === 'frost'))
    return cause + '下次在这一路左侧先种攻击芽，也可以从安全路线移栽一株。';
  if (!lane.some((p) => p.def.kind === 'wall' || p.def.kind === 'solar'))
    return cause + '给这一路的射手前方加一株屏障豆，拖住来敌。';
  return (
    cause +
    (b.fusionUnlocked()
      ? '在这一路左侧把攻击芽和减速草融合成霜芽，减慢敌人。'
      : '在这一路的屏障豆后方再补一株攻击芽。')
  );
}
