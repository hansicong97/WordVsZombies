/**
 * 战斗模拟：草坪网格、植物、敌人、投射物、割草机与波次推进。
 * 纯逻辑，不依赖 DOM；update 只推进模拟状态，事件通过 events 队列交给渲染层。
 * 答题冻结由外部 controller 控制（paused = true 时 update 空转动画帧）。
 */

import type {
  AnswerOutcome,
  BattleMode,
  GameEvent,
  LevelDef,
  PlantDef,
  SpawnItem,
  ZombieKindDef,
} from './types';
import { PLANTS, ZOMBIES, RECIPES } from './level';
import { reward } from './quiz';

// ---- 布局常量（逻辑坐标，渲染层按比例缩放）----
export const FIELD_W = 1120;
export const FIELD_H = 540;
export const GRID_X0 = 164;
export const GRID_Y0 = 0;
export const CELL_W = 92;
export const CELL_H = 100;
export const HOUSE_W = 130;
export const MOWER_X = 126;
export const BREACH_X = 115;
export const SPAWN_X = 1050;

export function cellCenter(row: number, col: number): [number, number] {
  return [GRID_X0 + col * CELL_W + CELL_W / 2, GRID_Y0 + row * CELL_H + CELL_H / 2];
}

export function rowCenterY(row: number): number {
  return GRID_Y0 + row * CELL_H + CELL_H / 2;
}

export function cellAt(x: number, y: number, rows = 3): [number, number] | null {
  if (x >= GRID_X0 && x < GRID_X0 + 9 * CELL_W && y >= GRID_Y0 && y < GRID_Y0 + rows * CELL_H) {
    const col = Math.floor((x - GRID_X0) / CELL_W);
    const row = Math.floor((y - GRID_Y0) / CELL_H);
    return [row, col];
  }
  return null;
}

export interface Plant {
  def: PlantDef;
  row: number;
  col: number;
  hp: number;
  maxHp: number;
  fireTimer: number;
  animT: number;
  flash: number; // 发射后坐动画
  hurt: number; // 被啃闪烁
  dying: number; // >0 表示正在枯萎消失
}

export interface Zombie {
  id: number;
  def: ZombieKindDef;
  row: number;
  x: number;
  hp: number;
  maxHp: number;
  state: 'walk' | 'eat' | 'dying';
  eatTarget: Plant | null;
  slowUntil: number; // 霜芽子弹命中带来的减速截止时刻
  inAura: boolean; // 当前是否处于减速草凉气内
  enraged: boolean; // 章节首领半血且无减速时冲刺
  animT: number;
  dieT: number;
  flash: number;
}

export interface Projectile {
  x: number;
  y: number;
  row: number;
  frost: boolean;
  vx: number;
  dead: boolean;
}

export interface Mower {
  row: number;
  x: number;
  state: 'idle' | 'run' | 'used';
}

export type BattlePhase = 'preview' | 'running' | 'won' | 'lost';

const PEA_SPEED = 430;
const FIRE_INTERVAL = 1.48;
const FROST_SLOW_SEC = 2.6;
const AURA_SLOW = 0.55; // 减速草内移动/啃食倍率
const HIT_SLOW = 0.5; // 霜芽命中后的移动/啃食倍率
const MOWER_SPEED = 380;
const DIE_SEC = 0.5;
const PLANT_DIE_SEC = 0.3;

export class Battle {
  readonly level: LevelDef;
  sun: number;
  time = 0; // 全局模拟时钟（冻结时停走）
  phase: BattlePhase = 'preview';
  waveIndex = 0; // 当前波（0 基），preview 阶段指即将开始的一波
  waveTime = 0; // 本波内时间
  plants: Plant[] = [];
  zombies: Zombie[] = [];
  projectiles: Projectile[] = [];
  mowers: Mower[];
  events: GameEvent[] = [];
  kills = 0;
  mowersUsed = 0;
  breachRow: number | null = null;
  paused = false;
  sunEarned = 0;
  private answered = new Map<string, number>();

  // 布阵变化时才重算相邻配方。战场绘制和卡槽每一帧都要读取它。
  private pairs?: ReturnType<Battle['findPairs']>;
  invalidateFormation() {
    this.pairs = undefined;
  }
  private setups: Array<{ plants: Plant[]; sun: number }> = [];
  get canUndo() {
    return this.phase === 'preview' && this.setups.length > 0;
  }
  private checkpoint() {
    if (this.phase === 'preview') this.setups.push({ plants: this.plants.slice(), sun: this.sun });
  }
  undo() {
    if (!this.canUndo) return false;
    const setup = this.setups.pop()!;
    this.invalidateFormation();
    this.plants = setup.plants;
    this.sun = setup.sun;
    this.events = [];
    return true;
  }

  private spawnIdx = 0;
  private waveSpawnDone = false;
  private waveCleared = false;
  private zid = 0;

  constructor(
    level: LevelDef,
    readonly mode: BattleMode = 'classic',
    bonusSun = 0,
  ) {
    this.level = level;
    this.sun = level.startSun + bonusSun;
    this.mowers = [];
    for (let r = 0; r < level.rows; r++) this.mowers.push({ row: r, x: MOWER_X, state: 'idle' });
  }

  /** 同词短时间重现只发纠正奖励。以战场时间计，暂停和后台不计入间隔。 */
  independentReward(id: string): number {
    const previous = this.answered.get(id);
    return previous !== undefined && this.time - previous < 7 - 1e-6 ? 10 : 25;
  }

  awardAnswer(outcome: AnswerOutcome & { word?: { id: string } }): number {
    if (this.phase !== 'running' || this.paused) return 0;
    let amount = reward(outcome);
    if (this.mode === 'sun' && outcome.word) {
      const id = outcome.word.id;
      if (outcome.first === 'correct') amount = this.independentReward(id);
      this.answered.set(id, this.time);
    }
    this.sun += amount;
    this.sunEarned += amount;
    return amount;
  }

  /** 解锁到当前波的植物种类。 */
  unlockedPlants(): PlantDef[] {
    const out: PlantDef[] = [];
    for (let i = 0; i <= this.waveIndex && i < this.level.waves.length; i++) {
      for (const k of this.level.waves[i].unlock) {
        if (!out.find((p) => p.kind === k)) out.push(PLANTS[k]);
      }
    }
    return out;
  }

  fusionUnlocked(): boolean {
    return this.unlockedPlants().some((p) => p.kind === 'frost');
  }

  plantAt(row: number, col: number, kind: string): boolean {
    if (this.phase === 'lost' || this.phase === 'won') return false;
    if (row < 0 || row >= this.level.rows || col < 0 || col >= this.level.cols) return false;
    const def = PLANTS[kind];
    if (!def || def.cost <= 0 || !Number.isInteger(row) || !Number.isInteger(col)) return false;
    if (!this.unlockedPlants().some((p) => p.kind === kind)) return false;
    if (this.plants.some((p) => p.row === row && p.col === col && p.dying <= 0)) return false;
    if (this.sun < def.cost) return false;
    this.checkpoint();
    this.invalidateFormation();
    this.sun -= def.cost;
    this.plants.push(this.makePlant(def, row, col));
    this.events.push({ type: 'plant', row, col });
    return true;
  }

  private makePlant(def: PlantDef, row: number, col: number): Plant {
    return {
      def,
      row,
      col,
      hp: def.hp,
      maxHp: def.hp,
      fireTimer: ['bloom', 'solar'].includes(def.kind) ? 6 : 0.4,
      animT: Math.random() * 3,
      flash: 0,
      hurt: 0,
      dying: 0,
    };
  }

  fusionPairs() {
    return (this.pairs ??= this.findPairs());
  }

  private findPairs() {
    const alive = this.plants.filter((p) => !p.dying);
    const unlocked = this.unlockedPlants();
    return RECIPES.flatMap((recipe) => {
      if (!unlocked.some((p) => p.kind === recipe.result)) return [];
      return alive
        .filter((p) => p.def.kind === recipe.a)
        .flatMap((a) =>
          alive
            .filter(
              (b) => b.def.kind === recipe.b && a.row === b.row && Math.abs(a.col - b.col) === 1,
            )
            .map((b) => ({ row: a.row, col: a.col, a, b, result: recipe.result })),
        );
    });
  }

  fuse(row: number, col: number, partner?: number): boolean {
    const pair = this.fusionPairs().find(
      (p) => p.row === row && p.col === col && (partner == null || p.b.col === partner),
    );
    if (!pair || this.phase === 'lost' || this.phase === 'won') return false;
    this.checkpoint();
    this.invalidateFormation();
    const { a, b, result } = pair;
    this.plants = this.plants.filter((p) => p !== a && p !== b);
    const left = Math.min(col, b.col);
    this.plants.push(this.makePlant(PLANTS[result], row, left));
    for (const z of this.zombies) {
      if (z.eatTarget === a || z.eatTarget === b) {
        z.eatTarget = null;
        z.state = 'walk';
      }
    }
    this.events.push({ type: 'fuse', row, col: left });
    return true;
  }

  /** 波次推进：预览阶段调用开始当前波。 */
  startWave(): void {
    if (this.phase !== 'preview') return;
    this.setups = [];
    this.phase = 'running';
    this.waveTime = 0;
    this.spawnIdx = 0;
    this.waveSpawnDone = false;
    this.waveCleared = false;
    this.events.push({ type: 'waveStart', index: this.waveIndex });
  }

  /** 清敌后由控制器推进波次，经典模式还需完成本波全部题目。 */
  advanceWave(): void {
    if (this.phase !== 'running') return;
    if (this.waveIndex + 1 < this.level.waves.length) {
      this.waveIndex++;
      this.invalidateFormation();
      this.spawnIdx = 0;
      this.projectiles = [];
      this.plants = this.plants.filter((p) => !p.dying);
      this.zombies = [];
      for (const p of this.plants) {
        p.flash = 0;
        p.hurt = 0;
      }
      for (const m of this.mowers) if (m.state === 'run') m.state = 'used';
      this.phase = 'preview';
    } else {
      this.phase = 'won';
    }
  }

  private spawnList(): SpawnItem[] {
    return this.level.waves[Math.min(this.waveIndex, this.level.waves.length - 1)].spawns;
  }

  /** 当前波剩余（尚未触发的）敌人，用于预告显示与波清判定。 */
  remainingSpawns(): SpawnItem[] {
    return this.spawnList().slice(this.spawnIdx);
  }

  private aliveZombies(): Zombie[] {
    return this.zombies.filter((z) => z.state !== 'dying');
  }

  waveEnemiesCleared(): boolean {
    return this.waveSpawnDone && this.aliveZombies().length === 0;
  }

  /** 各路最靠左的存活敌人 x（越小越危险）。无敌人为 null。 */
  laneDanger(): Array<number | null> {
    const out: Array<number | null> = new Array(this.level.rows).fill(null);
    for (const z of this.aliveZombies()) {
      if (out[z.row] === null || z.x < (out[z.row] as number)) out[z.row] = z.x;
    }
    return out;
  }

  /** 齐射：选定一路的所有攻击植物各追加一发；无射手时小屋支援一发。 */
  volley(row: number): void {
    if (this.mode === 'sun' || row < 0 || row >= this.level.rows) return;
    const shooters = this.plants.filter(
      (p) =>
        p.dying <= 0 &&
        (p.def.kind === 'sprout' || p.def.kind === 'frost') &&
        p.row === row &&
        (!this.laneHasEnemy(row) ||
          this.zombies.some(
            (z) => z.row === row && z.state !== 'dying' && z.x > cellCenter(row, p.col)[0],
          )),
    );
    if (shooters.length > 0) {
      for (const p of shooters) this.shootFrom(p);
    } else {
      this.projectiles.push({
        x: HOUSE_W,
        y: rowCenterY(row) - 18,
        row,
        frost: false,
        vx: PEA_SPEED,
        dead: false,
      });
    }
    this.events.push({ type: 'volley', row });
  }

  private shootFrom(p: Plant): void {
    const [cx, cy] = cellCenter(p.row, p.col);
    this.projectiles.push({
      x: cx + 26,
      y: cy - 24,
      row: p.row,
      frost: p.def.kind === 'frost',
      vx: PEA_SPEED,
      dead: false,
    });
    p.flash = 0.18;
    this.events.push({ type: 'shoot', row: p.row, col: p.col, frost: p.def.kind === 'frost' });
  }

  update(dt: number): void {
    // 答题冻结：战场上的一切（含动画）都停住
    if (this.paused || this.phase !== 'running') return;
    for (const p of this.plants) p.animT += dt;
    for (const z of this.zombies) z.animT += dt;
    // 枯萎动画
    this.updateDying(dt);
    this.updateProjectiles(dt);
    this.updateMowers(dt);

    this.time += dt;
    this.waveTime += dt;
    this.spawnEnemies();
    this.updateZombies(dt);
    this.updatePlantsFiring(dt);
  }

  private updateDying(dt: number): void {
    for (const z of this.zombies) {
      z.flash = Math.max(0, z.flash - dt);
      if (z.state === 'dying') z.dieT += dt;
    }
    this.zombies = this.zombies.filter((z) => !(z.state === 'dying' && z.dieT >= DIE_SEC));
    for (const p of this.plants) {
      if (p.dying > 0) p.dying += dt;
      if (p.hurt > 0) p.hurt = Math.max(0, p.hurt - dt);
      if (p.flash > 0) p.flash = Math.max(0, p.flash - dt);
    }
    this.plants = this.plants.filter((p) => !(p.dying > 0 && p.dying >= PLANT_DIE_SEC));
  }

  private updateProjectiles(dt: number): void {
    for (const pea of this.projectiles) {
      if (pea.dead) continue;
      const prevX = pea.x;
      pea.x += pea.vx * dt;
      if (pea.x > SPAWN_X + 40) pea.dead = true;
      // 扫掠碰撞：豌豆向右飞，检测本帧跨越区间 [prevX, pea.x] 是否撞上敌人（帧步长再大也不漏）
      for (const z of this.zombies) {
        if (z.state === 'dying' || z.row !== pea.row) continue;
        if (z.x + 26 >= prevX && z.x - 26 <= pea.x) {
          pea.dead = true;
          const piercing = pea.frost && (z.def.kind === 'armor' || z.def.boss);
          z.hp = Math.max(0, z.hp - (piercing ? 2 : 1));
          z.flash = 0.14;
          this.events.push({ type: 'hit', row: z.row, x: z.x });
          if (pea.frost) z.slowUntil = this.time + FROST_SLOW_SEC;
          if (z.hp <= 0) {
            z.state = 'dying';
            z.dieT = 0;
            z.eatTarget = null;
            this.kills++;
            this.events.push({ type: 'zombieDie', row: z.row, x: z.x });
          }
          break;
        }
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  private updateMowers(dt: number): void {
    for (const m of this.mowers) {
      if (m.state !== 'run') continue;
      m.x += MOWER_SPEED * dt;
      for (const z of this.zombies) {
        if (z.state === 'dying' || z.row !== m.row) continue;
        if (Math.abs(z.x - m.x) < 40) {
          z.state = 'dying';
          z.dieT = 0;
          z.eatTarget = null;
          this.kills++;
          this.events.push({ type: 'zombieDie', row: z.row, x: z.x });
        }
      }
      if (m.x > SPAWN_X + 60) m.state = 'used';
    }
  }

  private spawnEnemies(): void {
    if (this.phase !== 'running' || this.waveSpawnDone) return;
    const list = this.spawnList();
    while (this.spawnIdx < list.length && list[this.spawnIdx].t <= this.waveTime) {
      const s = list[this.spawnIdx++];
      const def = ZOMBIES[s.kind];
      this.zombies.push({
        id: this.zid++,
        def,
        row: s.row,
        x: SPAWN_X + (this.zid % 3) * 14,
        hp: def.hp,
        maxHp: def.hp,
        state: 'walk',
        eatTarget: null,
        slowUntil: 0,
        inAura: false,
        enraged: false,
        animT: Math.random() * 3,
        dieT: 0,
        flash: 0,
      });
    }
    if (this.spawnIdx >= list.length) this.waveSpawnDone = true;
  }

  private updateZombies(dt: number): void {
    const alive = this.plants.filter((p) => p.dying <= 0);
    for (const z of this.zombies) {
      if (z.state === 'dying') continue;
      // 减速：凉气范围或霜芽命中
      z.inAura = this.plants.some(
        (p) =>
          p.dying <= 0 &&
          p.def.kind === 'slow' &&
          p.row === z.row &&
          Math.abs(z.x - cellCenter(p.row, p.col)[0]) < CELL_W * 1.5,
      );
      const slowed = z.inAura || z.slowUntil > this.time;
      const mult = slowed ? (z.inAura ? AURA_SLOW : HIT_SLOW) : 1;
      z.enraged = !!z.def.boss && z.hp * 2 <= z.maxHp && !slowed;

      if (z.state === 'walk') {
        const prevFront = z.x - 26;
        const fastFlight = z.def.kind === 'fold' && z.x > (SPAWN_X + BREACH_X) / 2 && !slowed;
        const speed = fastFlight ? 2 : z.enraged ? 1.5 : 1;
        z.x -= z.def.speed * mult * speed * dt;
        // 前沿碰到植物 → 开始啃（带扫掠：一步跨过判定带也算追上）
        const front = z.x - 26;
        for (const p of alive) {
          if (p.row !== z.row) continue;
          const [cx] = cellCenter(p.row, p.col);
          if (front <= cx + CELL_W * 0.36 && prevFront >= cx - CELL_W * 0.36) {
            z.state = 'eat';
            z.eatTarget = p;
            break;
          }
        }
        // 突破判定：先触发小车，小车不可用则判负
        if (z.x < BREACH_X + 30) {
          const m = this.mowers[z.row];
          if (m.state === 'idle') {
            m.state = 'run';
            this.mowersUsed++;
            this.events.push({ type: 'mower', row: z.row });
          } else if (m.state !== 'run') {
            this.phase = 'lost';
            this.breachRow = z.row;
            this.events.push({ type: 'breach', row: z.row });
            return;
          }
        }
      } else if (z.state === 'eat') {
        const p = z.eatTarget;
        if (!p || p.dying > 0 || !this.plants.includes(p)) {
          z.state = 'walk';
          z.eatTarget = null;
        } else {
          const shield = z.def.boss && p.def.kind === 'solar' ? 0.5 : 1;
          p.hp -= z.def.eatDps * mult * shield * dt;
          p.hurt = 0.2;
          if (p.hp <= 0) {
            this.invalidateFormation();
            p.dying = 0.001;
            z.state = 'walk';
            z.eatTarget = null;
            this.events.push({ type: 'plantEaten', row: p.row, col: p.col });
          }
        }
      }
    }
  }

  private updatePlantsFiring(dt: number): void {
    for (const p of this.plants) {
      if (p.dying > 0) continue;
      if (p.def.kind === 'bloom' || p.def.kind === 'solar') {
        p.fireTimer -= dt;
        if (p.fireTimer <= 0) {
          p.fireTimer += 6;
          const amount = p.def.kind === 'bloom' ? 15 : 20;
          this.sun += amount;
          this.events.push({ type: 'sun', row: p.row, col: p.col, amount });
        }
        continue;
      }
      if (p.def.kind !== 'sprout' && p.def.kind !== 'frost') continue;
      const target = this.zombies.some(
        (z) => z.state !== 'dying' && z.row === p.row && z.x > cellCenter(p.row, p.col)[0] - 20,
      );
      if (!target) {
        p.fireTimer = Math.min(p.fireTimer, 0.5);
        continue;
      }
      p.fireTimer -= dt;
      if (p.fireTimer <= 0) {
        p.fireTimer = FIRE_INTERVAL;
        this.shootFrom(p);
      }
    }
  }

  /** 每波只结算一次。返回实发阳光，是否清波请用 waveEnemiesCleared() 判断。 */
  checkWaveClear(): number {
    if (this.phase === 'running' && this.waveEnemiesCleared() && !this.waveCleared) {
      this.waveCleared = true;
      const bonus = this.mode === 'sun' ? 0 : this.level.waves[this.waveIndex].sunBonus;
      this.sun += bonus;
      this.events.push({ type: 'waveClear', index: this.waveIndex });
      return bonus;
    }
    return 0;
  }

  /** 该路是否有存活敌人。 */
  laneHasEnemy(row: number): boolean {
    return this.aliveZombies().some((z) => z.row === row);
  }
}
