// 在 web 目录执行 node verify/balance.cjs。默认每关每组 200 局，传较小正整数可快速抽查。
// 只加载本地生产源码，在内存运行，无浏览器、存档或网络。
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildSync } = require('esbuild');

const source = buildSync({
  stdin: {
    contents: ['level', 'sim', 'sunQuestions', 'rng', 'quiz', 'scoring']
      .map((id) => "export * from './src/" + id + "'")
      .join('\n'),
    resolveDir: path.resolve(__dirname, '..'),
  },
  write: false,
  bundle: true,
  format: 'iife',
  globalName: 'lib',
  platform: 'node',
});
const { LEVELS, PLANTS, Battle, Rng, drawWords, SunQuestions, judge, starsForRound, acceptMakeup } =
  new Function(source.outputFiles[0].text + '\nreturn lib')();
// 按墙钟固定阅读节奏。在 0.75 倍速下，每真实秒推进 45 个模拟帧。
const speed = process.argv.includes('--slow') ? 0.75 : 1;
const samples = Number(process.argv.slice(2).find((value) => value !== '--slow') ?? 200);
assert.ok(Number.isInteger(samples) && samples > 0);
const strategies = [
  ['first', 1],
  ['first', 2],
  ['first', 4],
  [0.75, 4],
  [0.75, 8],
  [0.9, 4],
  [0.9, 8],
];
const empty = () => ({
  games: 0,
  win: 0,
  noRescueWin: 0,
  stars3: 0,
  stars3WithMakeup: 0,
  makeup: 0,
  questions: 0,
  correct: 0,
  sun: 0,
  seconds: 0,
});
function add(target, stats) {
  for (const key of Object.keys(target)) target[key] += stats[key];
}
function trial(level, rule, period, seed) {
  const b = new Battle(level, 'sun');
  const pool = drawWords(level, new Rng(seed));
  const director = new SunQuestions(pool, level.words, new Rng(250000 + seed));
  const answers = new Rng(510000 + seed);
  const log = [];
  let frame = 0;
  function answer(q) {
    assert.equal(q.options.length, 4);
    const right = q.type === 'en2cn' ? q.word.cn : q.word.en;
    const pick =
      rule === 'first'
        ? q.options[0]
        : answers.next() < rule
          ? right
          : q.options.find((v) => v !== right);
    return { word: q.word, type: q.type, ...judge(q, pick, false) };
  }
  for (const wave of level.waves) {
    const lanes = new Set(wave.spawns.map((e) => e.row));
    for (let r = 0; r < level.rows; r++) lanes.add(r);
    function deploy() {
      for (let c = 0; c < 4; c++)
        for (const r of lanes) {
          if (b.sun < PLANTS.sprout.cost) return;
          b.plantAt(r, c, 'sprout');
        }
    }
    deploy();
    b.startWave();
    while (b.phase === 'running' && !b.waveEnemiesCleared()) {
      assert.ok(b.waveTime < 90, '检查波次推进');
      b.update(1 / 60);
      frame++;
      if (b.phase !== 'running' || b.waveEnemiesCleared()) break;
      if (frame % (period * 60 * speed) === 0) {
        const entry = answer(director.next());
        if (entry.first !== 'correct') director.noteWrong(entry.word);
        log.push(entry);
        b.awardAnswer(entry);
        deploy();
      }
      b.events.length = 0;
    }
    if (b.phase === 'lost') break;
    b.checkWaveClear();
    b.advanceWave();
  }
  const win = b.phase === 'won';
  const round = {
    pool,
    mode: 'sun',
    log,
    win,
    planes: b.mowersUsed,
    makeup: [],
    makeupQuestions: [],
  };
  const stars = starsForRound(round);
  if (win) {
    for (let n = log.length; n < pool.length; n++) {
      const q = director.next();
      round.makeupQuestions.push(q);
      assert.ok(acceptMakeup(round, answer(q)));
    }
  }
  return {
    games: 1,
    win: +win,
    noRescueWin: +(win && !b.mowersUsed),
    stars3: +(stars === 3),
    stars3WithMakeup: +(starsForRound(round) === 3),
    makeup: round.makeup.length,
    questions: log.length,
    correct: log.filter((e) => e.first === 'correct').length,
    sun: b.sunEarned,
    seconds: frame / (60 * speed),
  };
}
const scenarios = strategies.map(([rule, seconds]) => {
  const total = empty();
  const levels = LEVELS.map((level, i) => {
    const stats = empty();
    for (let j = 1; j <= samples; j++) add(stats, trial(level, rule, seconds, i * 1000 + j));
    add(total, stats);
    return { id: level.id, ...stats };
  });
  const sunPerMinute = Math.round((total.sun * 600) / total.seconds) / 10;
  if (rule === 'first') assert.equal(total.stars3WithMakeup, 0);
  return { rule, seconds, sunPerMinute, total, levels };
});
console.log(JSON.stringify({ samples, speed, scenarios }, null, 2));
