import { type Battle, cellAt, cellCenter, CELL_W, GRID_X0 } from './sim';
import { studentKey } from './profiles';

const speeds = [1, 2, 0.75];
export function readSpeed() {
  try {
    const speed = Number(localStorage.getItem(studentKey('wvz-speed')));
    if (speeds.includes(speed)) return speed;
  } catch {
    /* 临时练习从正常速度开始。 */
  }
  return 1;
}

export function nextSpeed(current: number) {
  const speed = speeds[(speeds.indexOf(current) + 1) % speeds.length];
  try {
    localStorage.setItem(studentKey('wvz-speed'), String(speed));
  } catch {
    /* 存储不可用时仍能调速。 */
  }
  return speed;
}

/** 只扩展最外侧两列的触摸范围，拖到上下相邻路线之外时不种植。 */
export function aimedCell(x: number, y: number, rows: number, touch: boolean) {
  const right = GRID_X0 + 9 * CELL_W;
  const margin = CELL_W * 0.24;
  if (touch && x >= GRID_X0 - margin && x < right + margin)
    x = Math.max(GRID_X0, Math.min(right - 1, x));
  return cellAt(x, y, rows);
}

export function incoming(b: Battle, speed: number) {
  const queue = b.remainingSpawns();
  if (!queue.length) return '本波已出齐';
  const first = queue[0].t;
  const lanes = queue
    .filter((s) => s.t === first)
    .map((s) => s.row + 1)
    .join('、');
  const when = b.phase === 'preview' ? '首批' : Math.ceil((first - b.waveTime) / speed) + '秒后';
  return when + ' · ' + lanes + '路';
}

/** 按来敌顺序先补没有射手的路线，目标必须位于来敌左侧。 */
export function coverSpot(b: Battle): [number, number] | null {
  const danger = b.laneDanger();
  const lanes = [
    ...new Set([
      ...danger
        .map((x, row) => ({ x: x ?? Infinity, row }))
        .filter((item) => Number.isFinite(item.x))
        .sort((a, c) => a.x - c.x)
        .map((item) => item.row),
      ...b.remainingSpawns().map((s) => s.row),
    ]),
  ];
  const guarded = (row: number) =>
    b.plants.some(
      (p) => p.row === row && !p.dying && (p.def.kind === 'sprout' || p.def.kind === 'frost'),
    );
  lanes.sort((a, c) => Number(guarded(a)) - Number(guarded(c)));
  for (const row of lanes) {
    for (let col = 0; col < b.level.cols; col++) {
      if ((danger[row] ?? Infinity) <= cellCenter(row, col)[0] + CELL_W / 2) break;
      if (!b.plants.some((p) => !p.dying && p.row === row && p.col === col)) return [row, col];
    }
  }
  return null;
}
