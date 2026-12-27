// 本地原创小图。图鉴、来敌预告和草坪共用同一份透明矢量图。
const line = '#2e1831';
const path = (d: string, fill: string, width = 2.6, stroke = line) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`;
const oval = (cx: number, cy: number, rx: number, ry: number, fill: string, angle = 0) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${angle} ${cx} ${cy})" fill="${fill}"/>`;
const gradient = (id: string, colors: string[]) =>
  `<linearGradient id="${id}" x1=".2" y1="0" x2=".6" y2="1">${colors.map((color, i) =>
    `<stop offset="${i / (colors.length - 1)}" stop-color="${color}"/>`).join('')}</linearGradient>`;
const gold = 'url(#gold)', ink = 'url(#ink)', enamel = 'url(#enamel)', paper = 'url(#paper)';
const gleam = '#fff9df';

function sprite(shapes: string, tones: string[]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 100 100">
    <defs>
      ${gradient('gold', ['#fffbc2', '#ffcc48', '#d96a1f', '#ffda67'])}
      ${gradient('paper', ['#fffdf1', '#fff0c8', '#eca47f'])}
      ${gradient('ink', ['#ad76ea', '#6034a9', '#361b62', '#26143e'])}
      ${gradient('enamel', tones)}
    </defs><g stroke-linejoin="round" stroke-linecap="round">${shapes}</g></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

const jewel =
  path('M0 -10 L4 -3 10 0 4 3 0 10 -4 3 -10 0 -4 -3Z', gold, 1.6) +
  path('M-7 0 -3 -2 0 -7 0 0Z', gleam, 0);
const badge = (x: number, y: number) => `<g transform="translate(${x} ${y})">${jewel}</g>`;

// 三位首领都是墨团家族，黄眼睛、墨滴手脚和露齿笑使小尺寸下仍能辨认。
const inkKing =
  path('M16 68Q4 65 4 78Q5 88 14 81Q20 79 18 87Q17 96 27 96Q35 96 37 89Q46 95 59 91Q77 103 81 90Q91 94 92 85Q94 79 86 76C104 66 94 55 84 62C82 28 21 27 16 68Z', ink, 3.5) +
  path('M14 73Q22 75 27 83Q52 93 70 78Q60 93 36 87Q24 80 21 88Q22 76 14 73', '#9659c2', 0) +
  path('M63 76Q85 66 87 81Q72 77 70 84Q63 85 63 76', ink, 2) +
  oval(75, 75, 5, 2.3, '#c38af1', -18) + oval(10, 74, 3, 1.7, '#fad4ff', -40) +
  path('M20 55L36 64Q32 79 23 72Q18 68 20 55M40 64L63 52Q66 71 52 73Q41 75 40 64', gold) +
  oval(28, 65, 2.3, 5, line, -10) + oval(48, 65, 3, 5.4, line, 8) +
  path('M30 75Q39 80 50 75Q45 89 34 83Z', '#ff719f', 2) +
  path('M33 77L36 81 38 78M43 78L46 81 48 77', gleam, 0) +
  oval(69, 66, 5, 2.1, '#bf58af', -12) + oval(78, 63, 1.8, 1.6, '#ffbdd7');

const seal = sprite(inkKing +
  path('M33 39C46 27 24 23 31 11C37 0 59 0 66 11C75 24 54 29 68 39Z', enamel, 3.5) +
  path('M36 15Q42 5 56 9', 'none', 3.6, '#ffce9f') +
  path('M37 28Q48 31 61 27L61 34 37 35Z', gold, 1.8) +
  path('M10 48L13 36Q46 23 85 33L90 48 77 55Q50 52 15 59Z', enamel, 3.5) +
  path('M16 39Q36 31 69 34', 'none', 3, '#ffafa7') +
  path('M11 50Q49 40 90 45L90 52Q53 48 12 57Z', gold, 2) + badge(42, 44),
  ['#ff9670', '#fe433d', '#bc1a3c', '#7e1446']);

const binder = sprite(inkKing +
  path('M10 29Q12 24 18 24L74 19Q84 19 86 25L93 58 76 67 68 49 18 56Z', enamel, 3.5) +
  path('M75 23L85 27 91 57 80 60Z', '#1b4359', 0) +
  path('M16 31L70 26', 'none', 3, '#acfff4') +
  path('M12 49L74 41 78 49 12 57Z', gold, 2.2) +
  path('M29 46C34 32 20 28 23 14C26 2 56 0 62 12C68 24 54 32 60 42',
    'none', 9, line) +
  path('M29 46C34 32 20 28 23 14C26 2 56 0 62 12C68 24 54 32 60 42',
    'none', 4, '#fff3bd') +
  oval(29, 46, 4, 4, gold) + oval(60, 42, 4, 4, gold) + badge(45, 40),
  ['#7ff5c3', '#129e94', '#036477', '#18344e']);

const atlas = sprite(inkKing +
  path('M6 15L43 25 88 9 96 36 77 55Q58 48 42 56L14 52Z', enamel, 3.5) +
  path('M12 16Q26 8 42 23Q57 4 83 6L87 29Q57 27 44 43Q33 31 14 32Z', paper, 2.6) +
  path('M42 23L44 42M21 20L34 25M55 21L74 14M58 25L75 20', 'none', 1.6, '#be754b') +
  path('M6 29L43 45 93 23 95 34 43 54 7 39Z', gold, 2.3) +
  path('M71 35L87 28 93 66 84 61 78 69Z', '#c32b59', 2.2) +
  badge(44, 43) + badge(84, 51) +
  path('M34 6Q27 16 42 15Q31 24 27 14Q26 7 34 6Z', gold, 1.8),
  ['#a6bdfa', '#6167d3', '#482692', '#32185e']);

const fold = sprite(
  path('M28 57L60 13 65 52 95 32 84 53 97 67 58 62 45 81Z', enamel, 3.2) +
  path('M4 58L22 44 37 46 86 9 68 51 82 57 47 82 23 68Z', paper, 3.2) +
  path('M38 45L86 9 53 54 69 49 45 68Z', enamel, 2) +
  path('M25 69L47 88 82 57 52 65Z', enamel, 2.6) +
  path('M24 68L47 83 53 66Z', paper, 1.6) +
  path('M5 58L21 54 18 63Z', gold, 1.8) +
  path('M23 56L38 50Q37 64 28 63Q25 63 23 56Z', ink, 2) +
  oval(30, 56, 1.8, 1.7, gleam) + badge(59, 52) +
  path('M50 41L72 24', 'none', 2.5, '#ffddae'),
  ['#ffb06a', '#fc6459', '#bc2855', '#662865']);

export const inkArt = new Map(Object.entries({ fold, seal, binder, atlas }));
