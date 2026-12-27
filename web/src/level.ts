import type { LevelDef, PlantDef, QuizType, SpawnItem, ZombieKindDef } from './types';
import { builtinBank } from './words';
import { Rng } from './rng';

export const PLANTS: Record<string, PlantDef> = {
  sprout: {
    kind: 'sprout',
    name: '攻击芽',
    cost: 50,
    hp: 4,
    desc: '向右发射叶弹。种在左侧，给它留出射程。',
  },
  wall: { kind: 'wall', name: '屏障豆', cost: 25, hp: 15, desc: '举盾挡住怪物，替后排争取时间。' },
  slow: {
    kind: 'slow',
    name: '减速草',
    cost: 50,
    hp: 5,
    desc: '让身边一格半内的怪物移动和啃食变慢。',
  },
  bloom: {
    kind: 'bloom',
    name: '阳光铃',
    cost: 50,
    hp: 3,
    desc: '每 6 秒产出 15 阳光。越早种越划算。',
  },
  frost: {
    kind: 'frost',
    name: '霜芽',
    cost: 0,
    hp: 6,
    desc: '命中后减速一半，持续 2.6 秒。对铁盔和首领伤害翻倍。',
  },
  solar: {
    kind: 'solar',
    name: '金甲豆',
    cost: 0,
    hp: 24,
    desc: '每 6 秒产出 20 阳光。抵挡首领时受到的伤害减半。',
  },
};
export const RECIPES = [
  { a: 'sprout', b: 'slow', result: 'frost' },
  { a: 'wall', b: 'bloom', result: 'solar' },
] as const;
export const ZOMBIES: Record<string, ZombieKindDef> = {
  walker: {
    kind: 'walker',
    name: '墨水怪',
    speed: 43,
    hp: 4,
    eatDps: 1,
    desc: '慢悠悠地靠近。先在它的路线上种攻击芽。',
  },
  runner: {
    kind: 'runner',
    name: '橡皮怪',
    speed: 99,
    hp: 3,
    eatDps: 1.7,
    desc: '冲得快，常跟在墨水怪身后。用屏障豆拦住它。',
  },
  armor: {
    kind: 'armor',
    name: '铁盔怪',
    speed: 35,
    hp: 13,
    eatDps: 2.2,
    desc: '头盔能扛住大量攻击。双芽集火或用霜芽减速。',
  },
  fold: {
    kind: 'fold',
    name: '折纸燕',
    speed: 48,
    hp: 3,
    eatDps: 1.5,
    desc: '飞过前半场时速度翻倍。用减速草打断快飞，或在中段放屏障豆。',
  },
  seal: {
    kind: 'seal',
    name: '印章王',
    boss: true,
    speed: 37,
    hp: 10,
    eatDps: 1.8,
    desc: '校园首领。半血冲刺，用霜芽减速可压住冲刺。',
  },
  binder: {
    kind: 'binder',
    name: '装订王',
    boss: true,
    speed: 35,
    hp: 15,
    eatDps: 2.6,
    desc: '小镇首领。半血冲刺，金甲豆能挡住它的重击。',
  },
  atlas: {
    kind: 'atlas',
    name: '图册王',
    boss: true,
    speed: 32,
    hp: 19,
    eatDps: 3.2,
    desc: '雪原首领。半血冲刺，前排金甲豆配合霜芽破甲。',
  },
};
export const ALL = Object.values(builtinBank()).flat();
export const CHAPTERS = ['晴空校园', '金秋小镇', '星光雪原'];
// 每位数字表示来敌路线。同组同时入场，前缀确定敌人，默认墨水怪。
const kinds: Record<string, SpawnItem['kind']> = {
  r: 'runner',
  a: 'armor',
  f: 'fold',
  s: 'seal',
  b: 'binder',
  t: 'atlas',
};
type Script = [
  name: string,
  rows: number,
  sun: number,
  words: string,
  routes: string[],
  tips: string[],
];
const scripts: Script[] = [
  [
    '保卫文具角',
    3,
    100,
    'book pen bag pencil ruler eraser desk chair',
    ['2 2 2', 'r1 r3 2 r1 r3', '13 2 r13 2 13'],
    [
      '选攻击芽，种在中路左侧，再开战。',
      '上下两路都有快怪，给每路种一株攻击芽。',
      '紧挨攻击芽种减速草，点融合试试霜芽。',
    ],
  ],
  [
    '走廊追逐',
    3,
    125,
    'teacher student classroom window door one two three',
    ['13 r1 r3 13', '2 r2 13 r2 r13', '123 r2 r13 123 r2'],
    ['先守两侧，橡皮怪会追上前队。', '在中路的射手前加一面盾。', '盯住中路，把答题支援留给快怪。'],
  ],
  [
    '操场接力',
    4,
    150,
    'red blue hand eye nose book ruler teacher',
    ['14 r14 2 r2', '23 14 r23 r14 23', '14 s2 r14 r3 14 r14'],
    [
      '第四路开放。先守两边，再补第二路。',
      '第三路要来快怪，注意补防。',
      '印章王在第二路！霜芽能压住半血冲刺。',
    ],
  ],
  [
    '果园早市',
    4,
    150,
    'apple milk rice egg water beef noodles vegetable',
    ['23 23 f23 14', '14 f14 r14 23 14', 'r23 14 23 f14 r23 1234'],
    [
      '折纸燕前半程飞得快，试试中间两路放减速草。',
      '外侧快怪成群，用屏障豆拖住它们。',
      '留意快怪，及时补上被吃掉的前排。',
    ],
  ],
  [
    '厨房堡垒',
    4,
    150,
    'kitchen fridge table spoon chopsticks bedroom sofa phone',
    ['a2 3 23 14', 'a14 23 r14 23 14', 'a23 14 r23 a1 r14 23'],
    [
      '铁盔怪登场，第二路需要持续火力。',
      '屏障豆和阳光铃相邻可合成金甲豆。',
      '护甲后面有快怪，先补两条中路。',
    ],
  ],
  [
    '林间野餐',
    4,
    150,
    'cat dog bird fish apple kitchen egg water',
    ['a1 4 r14 23 r23', '23 a23 14 f14 23 r23', 'b1 r23 a4 a23 r14 1234'],
    [
      '第一路用霜芽牵制，第四路留意快怪。',
      '优先加强中路，别让铁盔怪吸走全部火力。',
      '装订王冲第一路，用金甲豆扛住重击。',
    ],
  ],
  [
    '雪地车站',
    5,
    175,
    'bike scientist hospital cinema museum dictionary tomorrow tonight',
    ['135 f15 3 24', 'a24 135 r24 15 r135', 'a3 f15 a15 24 r24 135'],
    [
      '五路开放。先守单数路，再补双数路。',
      '两路铁盔，试试把减速草种在盾后。',
      '从中央到两翼，分批补防。',
    ],
  ],
  [
    '云端气象台',
    5,
    175,
    'weather sunny cloudy rainy strong thin quiet friendly',
    ['24 a3 r24 15 f15', 'a15 24 f3 r15 a3 24', 'a24 135 r24 a15 f135 24 r3'],
    ['先守第二、四路，再守中间。', '两侧先承压，中路晚些需要支援。', '快怪紧跟护甲，留好齐射。'],
  ],
  [
    '星夜大考验',
    5,
    200,
    'angry worried hobby scientist weather tomorrow quiet dictionary',
    ['a3 15 r15 24 r24', 'a15 r24 a24 135 f15 a3', 'a135 r24 a24 f135 1245 r24 t3 r15'],
    [
      '先布中路，余下阳光用来防守两边。',
      '金甲豆能为最后一波攒下补给。',
      '第三路图册王压轴！霜芽破甲，金甲豆顶住冲刺。',
    ],
  ],
];
export const LEVELS: LevelDef[] = scripts.map(([name, rows, startSun, words, routes, tips], i) => {
  const types: QuizType[] =
    i < 2
      ? ['en2cn', 'en2cn', 'cn2en', 'en2cn', 'spell', 'cn2en']
      : i < 6
        ? ['cn2en', 'en2cn', 'spell', 'cn2en', 'spell', 'en2cn']
        : ['cn2en', 'spell', 'en2cn', 'spell', 'cn2en', 'spell'];
  return {
    id: 'L' + (i + 1),
    name,
    chapter: CHAPTERS[Math.floor(i / 3)],
    rows,
    cols: 9,
    startSun,
    words: words.split(' ').map((id) => ALL.find((w) => w.id === id)!),
    fusionHint: '同路相邻，融合后保留左边一格',
    waves: routes.map((line, w) => {
      const groups = line.split(' ');
      const spawns: SpawnItem[] = [];
      groups.forEach((g, j) => {
        const kind = kinds[g[0]];
        for (const c of kind ? g.slice(1) : g)
          spawns.push({
            row: Number(c) - 1,
            t: i === 0 && w === 0 ? 3 + j * 3.5 : 0.5 + j * (i >= 6 ? 2.25 : 2.75),
            kind: kind ?? 'walker',
          });
      });
      const times = w === 0 ? [4, 10] : [3, 8, 13];
      return {
        name: '第 ' + (w + 1) + ' 波',
        preview: tips[w],
        spawns,
        sunBonus: 50,
        questionSlots: times.map((t) => ({
          t,
          types: types.length ? [types.shift()!] : ['cn2en', 'en2cn', 'spell'],
        })),
        unlock:
          w === 0
            ? [
                'sprout',
                'wall',
                ...(i ? (['slow', 'frost'] as const) : []),
                ...(i >= 3 ? (['bloom'] as const) : []),
                ...(i >= 4 ? (['solar'] as const) : []),
              ]
            : i
              ? []
              : w === 1
                ? ['slow']
                : ['frost'],
      };
    }),
  };
});
export const SAMPLE_LEVEL = LEVELS[0];
export function drawWords(
  level: LevelDef,
  rng: Rng,
  previous: string[] = [],
  priority: (word: LevelDef['words'][number]) => number = () => 0,
) {
  const shuffled = rng.shuffle([...level.words]);
  return shuffled
    .sort(
      (a, b) =>
        Number(previous.includes(a.id)) - Number(previous.includes(b.id)) ||
        priority(a) - priority(b),
    )
    .slice(0, 6);
}
export const chapterOf = (i: number) => CHAPTERS.indexOf(LEVELS[i].chapter);
export const codeOf = (i: number) =>
  chapterOf(i) + 1 + '-' + (i - LEVELS.findIndex((l) => l.chapter === LEVELS[i].chapter) + 1);
