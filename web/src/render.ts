import { art, cast, boxes } from './ui';
import { Battle, BREACH_X, CELL_W, FIELD_W, SPAWN_X, cellCenter, type Zombie } from './sim';
import { inkArt } from './inkArt';
import { ZOMBIES } from './level';

// 首页只用道具图集。进入战场时才请求角色，并复用准备页已加载的同源资源。
let sheets: { actors: HTMLImageElement; items: HTMLImageElement } | undefined;
function loadSheets() {
  if (!sheets) {
    const actors = new Image(),
      items = new Image();
    actors.src = art('cast');
    items.src = art('items');
    sheets = { actors, items };
  }
  return sheets;
}

function rowPaths(h: number, cols: number) {
  const paths = [new Path2D(), new Path2D()];
  for (let col = 0; col < cols; col++)
    paths[col % 2].roundRect(cellCenter(0, col)[0] - CELL_W / 2 + 2, 2, CELL_W - 4, h - 4, 10);
  return paths;
}

// 首次入场时栅格化一次。后续逐帧绘制无需重解 SVG。
const sprites = new Map<string, HTMLCanvasElement>();
function sprite(kind: string, src: string) {
  const cached = sprites.get(kind);
  if (cached) return cached;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 256;
  sprites.set(kind, tile);
  const image = new Image();
  image.onload = () => tile.getContext('2d')!.drawImage(image, 0, 0);
  image.src = src;
  return tile;
}

type Fx = { row: number; x: number; age: number; color: string; text: string };
export class Field {
  private sheets = loadSheets();
  private grid?: { h: number; paths: Path2D[] };
  private fx: Fx[] = [];
  hover: number[] | null = null;
  constructor(
    private canvas: HTMLCanvasElement,
    private game: Battle,
    private motion: boolean,
  ) {}
  burst(row: number, x: number, color: string, text = '') {
    this.fx.push({ row, x, age: 0, color, text });
  }
  draw(t: number, dt: number, selection: string) {
    const b = this.game,
      el = this.canvas;
    const { actors, items } = this.sheets;
    const c = el.getContext('2d')!;
    const scale = Math.min(2, window.devicePixelRatio);
    const width = Math.round(el.clientWidth * scale),
      height = Math.round(el.clientHeight * scale);
    if (!width || !height) return;
    if (el.width !== width || el.height !== height) {
      el.width = width;
      el.height = height;
    }
    const compact = width / scale < 800;
    const H = (FIELD_W * height) / width;
    const h = H / b.level.rows,
      w = CELL_W;
    const yOf = (r: number) => (r + 0.5) * h;
    const size = Math.min(w * 1.1, h * 0.98);
    c.setTransform(width / FIELD_W, 0, 0, width / FIELD_W, 0, 0);
    c.clearRect(0, 0, FIELD_W, H);
    if (!this.motion) t = 0;
    const text = (label: string, x: number, y: number, font = 17, color = '#fff') => {
      c.font = `900 ${font}px "Microsoft YaHei",sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.strokeStyle = '#473327';
      c.lineWidth = 4;
      c.strokeText(label, x, y);
      c.fillStyle = color;
      c.fillText(label, x, y);
    };
    const pill = (
      x: number,
      y: number,
      ww: number,
      hh: number,
      fill: string,
      stroke = '',
      line = 2,
      radius = 10,
    ) => {
      c.beginPath();
      c.roundRect(x, y, ww, hh, radius);
      c.fillStyle = fill;
      c.fill();
      if (stroke) {
        c.strokeStyle = stroke;
        c.lineWidth = line;
        c.stroke();
      }
    };
    function actor(kind: string, x: number, y: number, s: number, rot = 0, flash = false) {
      const src = inkArt.get(kind);
      if (!src && !actors.naturalWidth) return;
      const [sx, sy, sw, sh] = src ? [0, 0, 256, 256] : boxes[cast.indexOf(kind)],
        factor = s / Math.max(sw, sh);
      c.save();
      c.translate(x, y);
      c.rotate(rot);
      if (flash) c.filter = 'brightness(1.7)';
      c.drawImage(
        src ? sprite(kind, src) : actors,
        sx,
        sy,
        sw,
        sh,
        (-sw * factor) / 2,
        (-sh * factor) / 2,
        sw * factor,
        sh * factor,
      );
      c.restore();
    }
    function shadow(x: number, y: number) {
      c.fillStyle = '#303a2555';
      c.beginPath();
      c.ellipse(x, y + size * 0.32, size * 0.38, size * 0.096, 0, 0, Math.PI * 2);
      c.fill();
    }
    function life(x: number, y: number, n: number, max: number, enemy = false, boss = false) {
      const width = size * (boss ? 0.94 : 0.65);
      pill(x - width / 2 - 1, y, width + 2, 8, '#49362b', boss ? '#ffe185' : '');
      pill(
        x - width / 2 + 1,
        y + 2,
        Math.max(0, ((width - 2) * n) / max),
        4,
        enemy ? '#ff7058' : '#9df353',
      );
      if (boss) pill(x - 1.2, y, 2.4, 8, '#ffe185');
    }
    if (this.grid?.h !== h) this.grid = { h, paths: rowPaths(h, b.level.cols) };
    const preview = b.phase === 'preview',
      pairs = b.fusionPairs();
    const danger = b.laneDanger(),
      warning = b.remainingSpawns();
    for (let r = 0; r < b.level.rows; r++) {
      const y = yOf(r),
        incoming = warning.filter((z) => z.row === r);
      const hot = danger[r] != null && danger[r]! < 420;
      // 未选卡时整行合批，仅引导格、悬停和种植候选需要逐格绘制。
      const guideRow =
        preview &&
        b.level.id === 'L1' &&
        !b.waveIndex &&
        r === 1 &&
        !b.plants.length &&
        (!selection || selection === 'sprout');
      if (!selection || selection === 'fuse') {
        c.save();
        c.translate(0, r * h);
        c.strokeStyle = hot ? '#fa604a' : '#534a2729';
        c.lineWidth = 2;
        for (const [parity, path] of this.grid.paths.entries()) {
          c.fillStyle = hot ? '#ee503a40' : (r + parity) % 2 ? '#20452016' : '#ffffff15';
          c.fill(path);
          c.stroke(path);
        }
        c.restore();
      }
      if (selection || guideRow)
        for (let col = 0; col < b.level.cols; col++) {
          const x = cellCenter(r, col)[0];
          const free = !b.plants.some((p) => p.row === r && p.col === col && !p.dying);
          const legal =
            selection === 'fuse'
              ? pairs.some((p) => p.row === r && (p.col === col || p.b.col === col))
              : !!selection && free;
          const hover = this.hover?.[0] === r && this.hover[1] === col;
          const guide = guideRow && col === 1;
          if ((!selection || selection === 'fuse') && !guide && !legal) continue;
          const fill = hot
            ? '#ee503a40'
            : legal
              ? '#fffbd653'
              : (r + col) % 2
                ? '#20452016'
                : '#ffffff15';
          pill(
            x - w / 2 + 2,
            r * h + 2,
            w - 4,
            h - 4,
            hover && legal ? '#fffdd69c' : fill,
            guide
              ? '#fffdf2'
              : legal
                ? selection === 'fuse'
                  ? '#38ffff'
                  : '#fff8d6ad'
                : hot
                  ? '#fa604a'
                  : '#534a2729',
            guide ? 4 : 2,
          );
          if (legal && selection !== 'fuse') {
            if (hover || guide) {
              c.globalAlpha = 0.66;
              actor(selection, x, y, size * 0.92);
              c.globalAlpha = 1;
            } else {
              c.fillStyle = '#fffde1bb';
              c.fillRect(x - 7, y - 1.5, 14, 3);
              c.fillRect(x - 1.5, y - 7, 3, 14);
            }
          }
          if (guide && !compact)
            text(
              selection ? '种这里' : '守中路',
              x,
              y + h * 0.31 + Math.sin(t * 5) * 3,
              17,
              '#fffec4',
            );
        }
      if (incoming.length && (preview || incoming[0].t - b.waveTime < 3)) {
        const x = 1046 + Math.sin(t * 5) * 4;
        // 波前突出首领所在路线。开战后倒计时严格对应下一位来敌。
        const next = (preview && incoming.find((s) => ZOMBIES[s.kind].boss)) || incoming[0];
        const boss = ZOMBIES[next.kind].boss;
        pill(
          x - (compact ? 27 : 47),
          y - 20,
          compact ? 54 : 98,
          40,
          boss ? '#472353' : '#73372ee8',
          boss ? '#ffce3d' : '#fff0bb',
          boss ? 4 : 2,
          18,
        );
        actor(next.kind, compact ? x : x - 24, y, boss ? 52 : 46);
        if (!compact)
          text(
            preview ? '×' + incoming.length : Math.ceil(incoming[0].t - b.waveTime) + 's',
            x + 21,
            y,
            19,
          );
      }
      if (hot) text(compact ? '!' : '危险', 123, y, compact ? 36 : 20, '#ffb098');
      const m = b.mowers[r];
      if (m.state !== 'used' && items.naturalWidth) {
        const s = Math.min(69, h * 0.85);
        c.drawImage(
          items,
          505,
          619,
          508,
          310,
          m.x - s / 2,
          y - s * 0.3 - (hot ? 22 : 0),
          s,
          s * 0.61,
        );
      }
    }
    for (const p of b.plants) {
      const x = cellCenter(p.row, p.col)[0],
        y = yOf(p.row);
      const bob = this.motion ? Math.sin(t * 3 + p.animT) * 2.4 : 0;
      shadow(x, y);
      actor(
        p.def.kind,
        x - p.flash * 24,
        y + bob,
        size * (1 - p.dying * 3),
        p.hurt ? Math.sin(t * 40) * 0.09 : bob / 60,
        !!p.hurt && bob > 1.8,
      );
      if (p.hp < p.maxHp) life(x, y + size * 0.33, p.hp, p.maxHp);
      if (selection === 'fuse' && pairs.some((pair) => pair.a === p))
        text('融合', x, y + size * 0.3, 16, '#9dffff');
    }
    const monster = (z: Zombie) => {
      const x = z.x,
        y = yOf(z.row),
        slow = z.slowUntil > b.time || z.inAura,
        flying = z.def.kind === 'fold' && x > (SPAWN_X + BREACH_X) / 2 && !slow,
        run = z.def.kind === 'runner' || flying || z.enraged,
        eating = z.state === 'eat';
      const bob = this.motion ? Math.sin(t * (eating ? 19 : run ? 14 : 7) + z.id) : 0;
      shadow(x, y);
      if ((flying || z.enraged) && z.state === 'walk') {
        const trail = z.enraged ? '#ff832a' : '#fffacd';
        for (let j = -1; j <= 1; j++)
          pill(
            x + size * 0.24,
            y + j * 10,
            size * (j ? 0.38 : 0.57) + 4 * bob,
            5,
            trail,
            '#ffefb0',
            1,
          );
      }
      if (slow) pill(x - size * 0.38, y + size * 0.23, size * 0.76, 12, '#8dfcffb0', '#d8ffff');
      c.globalAlpha = Math.max(0, 1 - z.dieT * 2);
      actor(
        z.def.kind,
        x + (eating ? bob * 6 : 0),
        y - Math.abs(bob) * 4 - z.dieT * 40,
        size * (z.def.boss ? 1.1 : z.def.kind === 'armor' || flying ? 1 : 0.92),
        bob * 0.085 - z.dieT * 3,
        z.flash > 0.05,
      );
      c.globalAlpha = 1;
      if (!z.dieT) {
        const offset = z.def.boss ? Math.min(h / 2 - 9, size * 0.4) : size * 0.33;
        life(x, y + offset, z.hp, z.maxHp, true, z.def.boss);
      }
    };
    b.zombies.forEach(monster);
    for (const p of b.projectiles) {
      const y = yOf(p.row) - size * 0.08;
      pill(p.x - 29, y - 4, 28, 8, p.frost ? '#bcffffaa' : '#fff796a0');
      pill(
        p.x - 9,
        y - 9,
        18,
        18,
        p.frost ? '#65eaff' : '#bcf845',
        p.frost ? '#22629b' : '#3a7627',
      );
      pill(p.x - 4, y - 6, 6, 6, 'white');
    }
    for (const f of this.fx) {
      f.age += dt;
      const y = yOf(f.row);
      c.globalAlpha = Math.max(0, 1 - f.age * 1.5);
      if (this.motion)
        for (let i = 0; i < 9; i++) {
          const angle = (i * 6.283) / 9,
            d = 9 + f.age * 90;
          pill(f.x + Math.cos(angle) * d, y + Math.sin(angle) * d, 7, 7, f.color);
        }
      if (f.text) text(f.text, f.x, y - 4 - f.age * 45, 24, f.color);
      c.globalAlpha = 1;
    }
    this.fx = this.fx.filter((f) => f.age < 0.7);
  }
}
