import { Battle, CELL_H, CELL_W, FIELD_W, cellCenter } from './sim';
import { aimedCell, coverSpot, incoming, nextSpeed, readSpeed } from './battleAid';
import { LEVELS, PLANTS, RECIPES, chapterOf, codeOf } from './level';
import { Relocation, defeatTip, garden } from './strategy';
import { battleBank } from './campaign';
import { Field } from './render';
import { newSeed, Rng } from './rng';
import { QuestionDirector, type Entry } from './quiz';
import { acceptMakeup, starsForRound, summarize } from './scoring';
import { ask } from './quizPanel';
import { sunPanel } from './sunPanel';
import {
  $,
  actions,
  app,
  art,
  button,
  icon,
  motion,
  pic,
  show,
  soundButton,
  store,
  toast,
} from './ui';
import { sfx } from './sfx';
import type { BattleMode, Question, WordPair } from './types';

export type Result = {
  mode: BattleMode;
  i: number;
  pool: WordPair[];
  log: Entry[];
  win: boolean;
  stars: number;
  kills: number;
  planes: number;
  advice: string;
  plantsLeft: number;
  sunEarned: number;
  session: string;
  previewed: Set<string>;
  makeup: Entry[];
  makeupQuestions: Question[];
  hintedId?: string;
};

export function applyMakeup(r: Result, entry: Entry): boolean {
  const accepted = acceptMakeup(r, entry);
  if (!accepted) return false;
  store.record(accepted.word, accepted.type, accepted, {
    mode: 'makeup',
    session: r.session,
    previewed: r.previewed.has(entry.word.id),
  });
  r.stars = starsForRound(r);
  store.improveBest(LEVELS[r.i].id, r.stars);
  return true;
}

export function play(
  i: number,
  pool: WordPair[],
  result: (r: Result) => void,
  exit: () => void,
  mode: BattleMode = 'classic',
  previewed: Set<string> = new Set(),
) {
  const session = Date.now().toString(36) + '-' + newSeed().toString(36);
  const level = { ...LEVELS[i], words: battleBank(store.raw, i) },
    b = new Battle(level, mode, garden(store.raw).sun),
    relocation = new Relocation(b),
    sunMode = mode === 'sun';
  // Only the six previewed words can become prompts. The level bank supplies distractors.
  const director = new QuestionDirector(pool, pool, new Rng(newSeed()));
  const plan = sunMode ? [] : director.plan(level.waves),
    log: Entry[] = [];
  let live: ReturnType<typeof sunPanel> | undefined;
  let selection = '',
    slot = 0,
    raf = 0,
    speed = readSpeed(),
    charges = 0,
    block = '',
    elapsed = 0,
    stamp = performance.now(),
    lastHud = '';
  const animated = motion();
  show(
    sunMode ? 'battle sun-mode' : 'battle',
    `<div class="terrain" style="background-image:url('${art('field' + chapterOf(i))}')">
    <header class="hud">
      <strong>${codeOf(i)} <span>${level.name}</span></strong>
      <div class="progress"></div><div class="undo"></div>
      <div class="tools">${button('speed', speed + '×', 'round', '调整速度')}${soundButton()}${button('pause', icon('pause'), 'round', '暂停')}</div>
    </header>
    <div class="lawn"><canvas aria-label="战场，方向键移动，回车布阵" tabindex="0"></canvas></div>
    <div class="dock"><div class="dispatch">
      <span class="forecast"></span>${button('cover', '快捷补防', 'green')}
      <span class="tip"></span></div><div class="tray"></div></div></div>
    ${
      sunMode
        ? `<section class="sun-quiz" aria-label="阳光连答">
      <div class="sun-intro">${pic('book')}<div><h2>阳光连答</h2>开战后在这里答题</div>
        ${icon('next')}<b>独立答对两题 ${icon('sun')} +50</b>${icon('next')}<b>${pic('sprout')}种一株攻击芽</b>
      </div></section>`
        : ''
    }
    <div class="overlay" hidden></div>`,
    () => cancelAnimationFrame(raf),
  );
  const canvas = $<HTMLCanvasElement>('canvas'),
    field = new Field(canvas, b, animated);
  const overlay = $('.overlay'),
    dock = $('.dock'),
    panel = app.querySelector<HTMLElement>('.sun-quiz');
  const wave = () => level.waves[b.waveIndex];
  const forecast = $('.forecast', dock),
    cover = $('[data-do=cover]', dock);
  let spot: [number, number] | null = null;
  let lastNotice = '';
  app.classList.toggle(
    'long-words',
    level.words.some((w) => w.en.length > 10 || w.cn.length > 5),
  );
  const shooters = () => b.unlockedPlants().filter((p) => p.cost > 0);
  const hint = () => {
    if (relocation.selected)
      return `移栽第 ${relocation.selected.row + 1} 路的${relocation.selected.def.name} · 点空格落下，再点原格取消`;
    if (selection === 'fuse') return '点亮起的植物，查看融合效果';
    if (selection) return PLANTS[selection].name + ' · 点空格种植，再点卡片取消';
    if (b.phase === 'running') {
      const empty = b
        .laneDanger()
        .findIndex(
          (x, r) =>
            x !== null &&
            x < 840 &&
            !b.plants.some(
              (p) => p.row === r && !p.dying && ['sprout', 'frost'].includes(p.def.kind),
            ),
        );
      if (empty >= 0)
        return `第 ${empty + 1} 路缺火力！${relocation.available ? '点其他路的植物，再点空格移栽' : '快补一株攻击芽'}`;
    }
    const boss = b.zombies.find((z) => z.def.boss && z.state !== 'dying');
    if (boss)
      return `第 ${boss.row + 1} 路 · ${boss.def.name}${boss.enraged ? '正要冲刺！用减速草或霜芽拦住它' : '出现！在射手前加盾'}`;
    if (sunMode && b.phase === 'running') {
      if (b.laneDanger().some((x) => x !== null && x < 420))
        return '怪物靠近校门了，快补一株屏障豆！';
      if (!i && !b.waveIndex) return '先给每路种一株攻击芽，再补第二列';
      if (b.waveIndex === 2 && (i === 1 || i === 7)) return '快怪要来了，用屏障豆帮攻击芽争取时间';
      return wave().preview;
    }
    if (!i && !b.waveIndex && b.plants.some((p) => p.def.kind === 'sprout' && p.row === 1))
      return b.phase === 'preview'
        ? '中路准备好了！点「开战」迎接墨水怪。'
        : '答题时战斗会停下，独立答对可获得 25 阳光和一次齐射。';
    if (b.phase === 'preview') return wave().preview;
    if (charges) return '点右侧「支援」选一路齐射';
    if (b.laneDanger().some((x) => x !== null && x < 420))
      return '有怪物靠近校门！每路纸飞机只能救场一次';
    return wave().preview;
  };
  function hud() {
    const notice = incoming(b, speed);
    if (notice !== lastNotice) forecast.textContent = lastNotice = notice;
    if (selection === 'sprout' && !spot) spot = coverSpot(b);
    if (selection !== 'sprout') spot = null;
    const key = [
      b.sun,
      b.canUndo,
      b.phase,
      b.waveIndex,
      selection,
      charges,
      log.length,
      b.kills,
      spot?.[0],
      hint(),
      b.fusionPairs().length,
    ].join('/');
    if (key === lastHud) return;
    lastHud = key;
    cover.hidden = !spot;
    forecast.hidden = !!spot;
    if (spot) cover.textContent = '快种第 ' + (spot[0] + 1) + ' 路';
    $('.progress').innerHTML =
      `<span>第 ${b.waveIndex + 1} / ${level.waves.length} 波</span>` +
      (sunMode
        ? `<span>已答 ${log.length} 题</span>`
        : `<meter min="0" max="8" value="${log.length}"></meter><span>${log.length}/8 题</span>`);
    $('.undo').innerHTML = b.canUndo ? button('undo', icon('retry') + '撤销') : '';
    const cards = shooters()
      .map((p, index) =>
        button(
          p.kind,
          `${sunMode ? `<kbd>${'QWER'[index]}</kbd>` : ''}${pic(p.kind)}<span>${p.name}<b>${icon('sun')}${p.cost}</b></span>`,
          'seed ' + (selection === p.kind ? 'active ' : b.sun < p.cost ? 'poor' : ''),
          p.name,
        ),
      )
      .join('');
    $('.tip', dock).textContent = hint();
    $('.tray', dock).innerHTML = `
      <div class="wallet">${icon('sun')}${b.sun}</div>${cards}
      ${b.fusionUnlocked() ? button('fusion', icon('fuse') + '融合', 'blend ' + (selection === 'fuse' ? 'active' : b.fusionPairs().length ? 'ready' : '')) : ''}
      ${charges ? button('lane', pic('plane') + '支援 ×' + charges, 'green assist') : ''}
      ${b.phase === 'preview' ? button('start', '开战' + icon('play'), 'gold start') : `<b class="kills">击退 ${b.kills}</b>`}`;
  }
  function modal(name: string, html: string) {
    block = name;
    $('.terrain').inert = true;
    if (panel) panel.inert = true;
    overlay.hidden = false;
    overlay.innerHTML = `<div class="paper modal">${html}</div>`;
    ($('[data-do=resume]', overlay) ?? $('button', overlay))?.focus({ preventScroll: true });
  }
  function resume() {
    block = '';
    $('.terrain').inert = false;
    if (panel) panel.inert = false;
    overlay.hidden = true;
    overlay.innerHTML = '';
    overlay.onclick = null;
    stamp = performance.now();
    document.onkeydown = keys;
    hud();
    app.focus({ preventScroll: true });
  }
  function pause() {
    if (block) return;
    modal(
      'pause',
      `${pic('sprout')}<h2>休息一下</h2><p>${
        sunMode
          ? '数字 1–4 答题，Q W E R 选卡。独立答对赚 25 阳光，同词间隔不足 7 秒或借助提示赚 10 阳光。'
          : '每路纸飞机能救场一次。答题时战斗会停下。'
      } 每波可移栽一次，点植物再点空格。选攻击芽后可点「快种」补防。点速度按钮可切到 0.75× 慢速。</p>
      <footer>${button('exit', '返回地图')}${button('resume', '继续战斗', 'gold')}</footer>`,
    );
  }
  function lanes() {
    if (!charges) return resume();
    const danger = b.laneDanger();
    modal(
      'lane',
      `<h2>选一路齐射</h2><p>每株射手追加一发，空路由校门支援</p>
      <div class="lanes">${danger.map((x, r) => button('row' + r, `第 ${r + 1} 路 <small>${x == null ? '暂无敌人' : x < 420 ? '危险' : b.zombies.filter((z) => z.row === r && z.state !== 'dying').length + ' 只'}</small>`, x != null ? 'green' : '')).join('')}</div>
      ${button('resume', '留到稍后', 'link')}`,
    );
  }
  function fusion(row: number, col: number) {
    const pairs = b
      .fusionPairs()
      .filter((p) => p.row === row && (p.col === col || p.b.col === col));
    if (!pairs.length) return toast('选一对同路相邻的配方植物');
    modal(
      'combine',
      `<h2>融合预览</h2>${pairs
        .map(
          ({
            a,
            b,
            result,
          }) => `<div class="recipe">${pic(a.def.kind)} + ${pic(b.def.kind)} = ${pic(result)}</div>
      <p>${PLANTS[result].name} · ${PLANTS[result].desc}</p>
      ${button('pair-' + a.row + '-' + a.col + '-' + b.col, '合到第 ' + (Math.min(a.col, b.col) + 1) + ' 格', 'green')}`,
        )
        .join('')} ${button('resume', '取消', 'link')}`,
    );
  }
  function cell(r: number, col: number) {
    if (block) return;
    if (relocation.selected) {
      const cancel = relocation.selected.row === r && relocation.selected.col === col;
      if (!cancel && !relocation.move(r, col)) toast('不能移到这里，请选空格。被啃食时无法移栽。');
      relocation.selected = undefined;
      hud();
      return;
    }
    if (selection === 'fuse') return fusion(r, col);
    if (!selection && i === 0 && b.waveIndex === 0 && r === 1 && col === 1 && !b.plants.length)
      selection = 'sprout';
    if (!selection) {
      const p = b.plants.find((p) => p.row === r && p.col === col && !p.dying);
      if (p && relocation.available) {
        if (!relocation.select(p)) return toast('这株植物正被啃食，暂时无法移栽');
        hud();
        return;
      }
      return toast(p ? p.def.name + ' · ' + p.def.desc : '先选下方的植物卡');
    }
    if (!b.plantAt(r, col, selection)) return toast('这里已经有伙伴了，换个空格吧');
    selection = '';
    hud();
  }
  function handle(a: string) {
    if (a === 'exit' && block === 'pause') {
      exit();
      return;
    }
    if (a === 'resume') return resume();
    if (block === 'lane' && a.startsWith('row') && charges) {
      charges--;
      b.volley(+a.slice(3));
      resume();
      return;
    }
    if (block === 'combine' && a.startsWith('pair-')) {
      const [, r, c, d] = a.split('-').map(Number);
      b.fuse(r, c, d);
      selection = '';
      resume();
      return;
    }
    if (block) return;
    if (a === 'pause') return pause();
    if (a === 'cover' && selection === 'sprout' && spot) {
      const [row, col] = spot;
      if ((b.laneDanger()[row] ?? Infinity) <= cellCenter(row, col)[0] + CELL_W / 2) {
        spot = null;
        hud();
        return toast('来敌已靠近，请重新选格');
      }
      return cell(row, col);
    }
    if (a === 'undo') {
      b.undo();
      selection = '';
      hud();
      return;
    }
    if (a === 'speed') {
      speed = nextSpeed(speed);
      $('[data-do=speed]').textContent = speed + '×';
    }
    if (a === 'lane') return lanes();
    if (a === 'start' && b.phase === 'preview') {
      if (!i && !b.waveIndex && !b.plants.some((p) => p.row === 1 && p.def.kind === 'sprout')) {
        if (b.sun < 50) {
          toast('点撤销收回阳光，再把攻击芽种在中路');
          return;
        }
        selection = 'sprout';
        toast('点中路亮格，放下第一株攻击芽');
        hud();
        return;
      }
      selection = '';
      b.startWave();
      if (panel) live = sunPanel(panel, pool, level.words, record, (id) => b.independentReward(id));
      sfx.wave();
    }
    if (a === 'fusion' || PLANTS[a]) relocation.selected = undefined;
    if (a === 'fusion') {
      if (!b.fusionPairs().length) {
        modal(
          'recipe',
          `<h2>融合配方</h2><p>把两株植物种在同一路相邻的格子</p>${RECIPES.filter((recipe) =>
            b.unlockedPlants().some((p) => p.kind === recipe.result),
          )
            .map(
              (recipe) =>
                `<div class="recipe">${pic(recipe.a)} + ${pic(recipe.b)} = ${pic(recipe.result)}</div>${PLANTS[recipe.result].name} · ${PLANTS[recipe.result].desc}`,
            )
            .join('')}<footer>${button('resume', '知道了', 'green')}</footer>`,
        );
        return;
      }
      selection = selection === 'fuse' ? '' : 'fuse';
    }
    if (shooters().some((p) => p.kind === a)) {
      if (b.sun < PLANTS[a].cost) {
        const need = PLANTS[a].cost - b.sun;
        const tip = sunMode
          ? live
            ? '看题目旁的阳光奖励，继续答题吧'
            : '开战后答题赚阳光'
          : '答题或守完一波可获得';
        return toast('还差 ' + need + ' 阳光，' + tip);
      }
      selection = selection === a ? '' : a;
    }
    hud();
  }
  actions(app, handle);
  function pointer(e: MouseEvent) {
    const box = canvas.getBoundingClientRect();
    return aimedCell(
      ((e.clientX - box.left) * FIELD_W) / box.width,
      ((e.clientY - box.top) * CELL_H * level.rows) / box.height,
      level.rows,
      'pointerType' in e && e.pointerType === 'touch',
    );
  }
  canvas.onpointermove = (e) => {
    field.hover = pointer(e);
  };
  canvas.onpointerdown = (e) => {
    if (e.isPrimary) field.hover = pointer(e);
  };
  canvas.onpointerleave = () => (field.hover = null);
  canvas.onclick = (e) => {
    const rc = pointer(e);
    if (rc) cell(...rc);
  };
  // 拖卡和点按共享落点规则。拖动时不重建正在接收触控的按钮。
  dock.onpointerdown = (e) => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('.seed');
    if (!el || !e.isPrimary || e.button !== 0) return;
    const kind = el.dataset.do!;
    if (b.sun < PLANTS[kind].cost) return;
    const previous = selection;
    let dragging = false;
    el.setPointerCapture(e.pointerId);
    dock.onpointermove = (move) => {
      if (move.pointerId !== e.pointerId || block) return;
      if (!dragging && Math.hypot(move.clientX - e.clientX, move.clientY - e.clientY) < 10) return;
      if (!dragging) dock.setPointerCapture(e.pointerId);
      dragging = true;
      relocation.selected = undefined;
      selection = kind;
      field.hover = pointer(move);
    };
    const release = (end: PointerEvent) => {
      if (end.pointerId !== e.pointerId) return;
      dock.onpointermove = dock.onpointerup = dock.onpointercancel = null;
      if (block) {
        selection = previous;
        return;
      }
      if (end.type === 'pointercancel') {
        selection = previous;
        field.hover = null;
        hud();
        return;
      }
      if (!dragging) return; // 短按交给原生 click，避免触屏合成点击导致重复选卡
      const rc = pointer(end);
      if (rc) cell(...rc);
      else selection = previous;
      field.hover = null;
      hud();
    };
    dock.onpointerup = dock.onpointercancel = release;
  };
  canvas.oncontextmenu = (e) => {
    e.preventDefault();
    relocation.selected = undefined;
    selection = '';
    hud();
  };
  function keys(e: KeyboardEvent) {
    if (e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (k === 'Escape') {
      if (block) resume();
      else if (selection || relocation.selected) {
        relocation.selected = undefined;
        selection = '';
        hud();
      } else pause();
      return;
    }
    if (block) return;
    if (k === ' ' && document.activeElement?.tagName === 'BUTTON') return;
    if (k === ' ') {
      e.preventDefault();
      if (b.phase === 'preview') handle('start');
      else pause();
    }
    if (/^[1-4]$/.test(k) && live) {
      e.preventDefault();
      live.answer(+k - 1);
      return;
    }
    const card =
      sunMode && /^[qwer]$/i.test(k)
        ? 'qwer'.indexOf(k.toLowerCase())
        : /^[1-4]$/.test(k)
          ? +k - 1
          : -1;
    if (card >= 0 && shooters()[card]) handle(shooters()[card].kind);
    if (k.startsWith('Arrow')) {
      e.preventDefault();
      canvas.focus();
      let [r, c] = field.hover ?? [1, 1];
      r += Number(k === 'ArrowDown') - Number(k === 'ArrowUp');
      c += Number(k === 'ArrowRight') - Number(k === 'ArrowLeft');
      field.hover = [Math.max(0, Math.min(level.rows - 1, r)), Math.max(0, Math.min(8, c))];
    }
    if (k === 'Enter' && field.hover && document.activeElement === canvas)
      cell(field.hover[0], field.hover[1]);
  }
  document.onkeydown = keys;
  document.onvisibilitychange = () => {
    if (document.hidden) pause();
  };
  window.onblur = pause;

  function record(entry: Entry) {
    log.push(entry);
    store.record(entry.word, entry.type, entry, {
      mode,
      session,
      previewed: previewed.has(entry.word.id),
    });
    if (!store.storageOk) $('#temporary').hidden = false;
    const amount = b.awardAnswer(entry);
    hud();
    return amount;
  }

  function question() {
    const task =
      log.length < 6
        ? plan[b.waveIndex][slot]
        : director.recall(plan.flat()[log.length - 6], plan[1][0]);
    const q = director.buildWith(task.word, task.type, level.words);
    slot++;
    block = 'quiz';
    $('.terrain').inert = true;
    overlay.hidden = false;
    let ready = false;
    const threat = b.laneDanger().map((x) => x ?? Infinity);
    const priority = threat.indexOf(Math.min(...threat));
    ask(
      overlay,
      q,
      level.words,
      log.length + 1 + '/8',
      (entry) => {
        if (entry.first === 'wrong') director.noteWrong(entry.word, entry.type);
        else {
          charges++;
          ready = true;
        }
        record(entry);
      },
      (choice) => {
        resume();
        if (!ready) return;
        if (choice === 'quick') {
          charges--;
          b.volley(priority);
          hud();
        }
        if (choice === 'next') lanes();
      },
      true,
      Number.isFinite(threat[priority]) ? priority : undefined,
    );
  }
  let settled = false;
  function finish() {
    if (settled) return;
    settled = true;
    const win = b.phase === 'won';
    const remaining = win && live ? live.remaining(summarize(pool, log).missing.length) : null;
    const round: Result = {
      mode,
      advice: defeatTip(b),
      plantsLeft: b.plants.filter((p) => !p.dying).length,
      i,
      pool,
      log,
      win,
      stars: 0,
      kills: b.kills,
      planes: b.mowersUsed,
      sunEarned: b.sunEarned,
      session,
      previewed,
      makeup: [],
      ...(remaining ?? { makeupQuestions: [] }),
    };
    round.stars = starsForRound(round);
    store.finishLevel(level.id, round.stars, win);
    if (win) sfx.win();
    else sfx.lose();
    result(round);
  }
  function frame(now: number) {
    const dt = Math.max(0, Math.min(0.1, (now - stamp) / 1000));
    stamp = now;
    if (!block) {
      elapsed += dt;
      if (b.phase === 'running') {
        for (let left = dt * speed; left > 0 && b.phase === 'running'; left -= 1 / 60)
          b.update(Math.min(1 / 60, left));
        if ((b.phase as string) === 'lost') return finish();
        live?.update(dt);
        const due = plan[b.waveIndex]?.[slot];
        if (due && (b.waveTime >= due.slot.t || b.waveEnemiesCleared())) question();
        else if (!due && b.waveEnemiesCleared()) {
          const bonus = b.checkWaveClear();
          relocation.selected = undefined;
          b.advanceWave();
          if ((b.phase as string) === 'won') return finish();
          if (sunMode) {
            // 连战保留当前题目和正在选择的种子卡，无需再次点开战。
            b.startWave();
            toast('第 ' + (b.waveIndex + 1) + ' 波来了！');
            sfx.wave();
          } else {
            slot = 0;
            selection = '';
            toast('守住了！阳光 +' + bonus);
            sfx.sun();
          }
        }
      }
      for (const e of b.events.splice(0)) {
        if (e.type === 'plant' || e.type === 'fuse') {
          field.burst(
            e.row,
            cellCenter(e.row, e.col)[0],
            '#fff5ac',
            e.type === 'plant' ? '' : '融合！',
          );
          if (e.type === 'plant') sfx.plant();
          else sfx.fuse();
        }
        if (e.type === 'sun')
          field.burst(e.row, cellCenter(e.row, e.col)[0], '#ffef61', '+' + e.amount);
        if (e.type === 'hit') field.burst(e.row, e.x, '#fffbd6');
        if (e.type === 'zombieDie') {
          field.burst(e.row, e.x, '#dca9ff');
          sfx.die();
        }
        if (e.type === 'mower') {
          toast('第 ' + (e.row + 1) + ' 路纸飞机出动！');
          sfx.mower();
        }
        if (e.type === 'volley') {
          field.burst(e.row, 235, '#fcffae', '齐射！');
          sfx.pea();
        }
      }
      hud();
      field.draw(elapsed, dt, relocation.selected?.def.kind ?? selection);
    }
    raf = requestAnimationFrame(frame);
  }
  hud();
  raf = requestAnimationFrame(frame);
}
