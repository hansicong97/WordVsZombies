/** 词库：内置 60 词、首关词池、出题选项生成与旧 words.json 校验。 */

import type { WordPair, QuizType } from './types';
import { Rng } from './rng';

type Pair = [en: string, cn: string];

/** 与桌面版同源的分级练习示例。 */
const BUILTIN: Record<number, Pair[]> = {
  1: [
    ['apple', '苹果'],
    ['cat', '猫'],
    ['dog', '狗'],
    ['red', '红色的'],
    ['blue', '蓝色的'],
    ['book', '书'],
    ['pen', '钢笔'],
    ['bag', '书包'],
    ['one', '一'],
    ['two', '二'],
    ['three', '三'],
    ['hand', '手'],
    ['eye', '眼睛'],
    ['nose', '鼻子'],
    ['milk', '牛奶'],
  ],
  2: [
    ['pencil', '铅笔'],
    ['ruler', '尺子'],
    ['eraser', '橡皮'],
    ['teacher', '老师'],
    ['student', '学生'],
    ['classroom', '教室'],
    ['desk', '课桌'],
    ['chair', '椅子'],
    ['window', '窗户'],
    ['door', '门'],
    ['bird', '鸟'],
    ['fish', '鱼'],
    ['rice', '米饭'],
    ['egg', '鸡蛋'],
    ['water', '水'],
  ],
  3: [
    ['strong', '强壮的'],
    ['thin', '瘦的'],
    ['quiet', '安静的'],
    ['friendly', '友好的'],
    ['kitchen', '厨房'],
    ['bedroom', '卧室'],
    ['phone', '电话'],
    ['fridge', '冰箱'],
    ['sofa', '沙发'],
    ['table', '桌子'],
    ['beef', '牛肉'],
    ['noodles', '面条'],
    ['vegetable', '蔬菜'],
    ['spoon', '勺子'],
    ['chopsticks', '筷子'],
  ],
  4: [
    ['bike', '自行车'],
    ['scientist', '科学家'],
    ['hospital', '医院'],
    ['cinema', '电影院'],
    ['museum', '博物馆'],
    ['dictionary', '词典'],
    ['tomorrow', '明天'],
    ['tonight', '今晚'],
    ['weather', '天气'],
    ['sunny', '晴朗的'],
    ['cloudy', '多云的'],
    ['rainy', '下雨的'],
    ['angry', '生气的'],
    ['worried', '担心的'],
    ['hobby', '爱好'],
  ],
};

function toPairs(pairs: Pair[]): WordPair[] {
  return pairs.map(([en, cn]) => ({ id: wordId({ en, cn }), en, cn }));
}

// 保持原有战役、关卡存档使用的编号。自定义词义的编号与导入顺序、所在级别无关。
const original = new Map(Object.values(BUILTIN).flat());
export function wordId({ en, cn }: Pick<WordPair, 'en' | 'cn'>): string {
  const key = en.toLowerCase();
  return original.get(key) === cn.trim() ? key : key + ':' + cn.trim();
}

export function canonicalWord(w: Pick<WordPair, 'en' | 'cn'>): WordPair {
  return { id: wordId(w), en: w.en, cn: w.cn.trim() };
}

/** 内置四级词包。 */
export function builtinBank(): Record<number, WordPair[]> {
  const out: Record<number, WordPair[]> = {};
  for (const k of [1, 2, 3, 4]) out[k] = toPairs(BUILTIN[k]);
  return out;
}

/** 首关“保卫文具角”的 8 个候选词（一级的 book/pen/bag + 二级 pencil/ruler/eraser/desk/chair）。 */
export const SAMPLE_WORDS: WordPair[] = toPairs([
  ['book', '书'],
  ['pen', '钢笔'],
  ['bag', '书包'],
  ['pencil', '铅笔'],
  ['ruler', '尺子'],
  ['eraser', '橡皮'],
  ['desk', '课桌'],
  ['chair', '椅子'],
]);

/** 每局从 8 词中选 6 个，留下 2 个作换题型复现的后备。 */
export function pickRoundWords(rng: Rng): WordPair[] {
  return rng.shuffle([...SAMPLE_WORDS]).slice(0, 6);
}

export interface OldBankData {
  levels: Record<string, { en: string; cn: string }[]>;
}

/** 校验旧版 words.json（与桌面版 validate_bank 同规则）。合法返回 null，否则返回错误描述。 */
export function validateOldBank(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return '顶层不是 JSON 对象';
  const levels = (data as Record<string, unknown>).levels;
  if (typeof levels !== 'object' || levels === null) return '缺少 levels 对象';
  const lv = levels as Record<string, unknown>;
  for (const key of ['1', '2', '3', '4']) {
    if (!(key in lv)) return `缺少第 ${key} 级词库`;
    const items = lv[key];
    if (!Array.isArray(items) || items.length === 0) return `第 ${key} 级词库为空或不是列表`;
    const ens = new Set<string>();
    const cns = new Set<string>();
    for (const [index, it] of items.entries()) {
      if (typeof it !== 'object' || it === null)
        return `第 ${key} 级第 ${index + 1} 条存在非对象词条`;
      const en = (it as Record<string, unknown>).en;
      const cn = (it as Record<string, unknown>).cn;
      if (typeof en !== 'string' || !en || !/^[a-zA-Z]+$/.test(en) || en.length > 16) {
        return `第 ${key} 级第 ${index + 1} 条英文词不合法：${String(en)}（需纯字母且不超过 16 字符）`;
      }
      if (typeof cn !== 'string' || !cn.trim() || cn.length > 8) {
        return `第 ${key} 级第 ${index + 1} 条中文释义不合法：${String(cn)}（需 1~8 个字）`;
      }
      if (ens.has(en.toLowerCase())) return `第 ${key} 级英文重复：${en}`;
      if (cns.has(cn.trim())) return `第 ${key} 级中文重复：${cn}`;
      ens.add(en.toLowerCase());
      cns.add(cn.trim());
    }
  }
  return null;
}

/** 解析（已校验的）旧词库为分级词包。 */
export function parseOldBank(data: OldBankData): Record<number, WordPair[]> {
  const out: Record<number, WordPair[]> = {};
  for (const k of ['1', '2', '3', '4']) {
    out[Number(k)] = data.levels[k].map(canonicalWord);
  }
  return out;
}

/**
 * 生成选择题选项：正确答案 + 3 个干扰项。
 * 优先从题池里选同类词（ruler/eraser 这类近邻干扰更有学习价值），不足时从全库补。
 */
export function makeOptions(
  correct: string,
  pool: WordPair[],
  field: 'cn' | 'en',
  rng: Rng,
  allPairs: WordPair[],
): string[] {
  const key = (v: string) => (field === 'en' ? v.toLowerCase() : v);
  const seen = new Set([key(correct)]);
  const uniq: string[] = [];
  for (const p of [...pool, ...allPairs]) {
    const v = p[field];
    if (!seen.has(key(v))) {
      seen.add(key(v));
      uniq.push(v);
    }
  }
  const distractors = rng.shuffle(uniq).slice(0, 3);
  return rng.shuffle([correct, ...distractors]);
}

/** 拼词题字母卡：正确字母 + 少量干扰字母，打乱。 */
export function makeCards(word: string, rng: Rng): string[] {
  const letters = word.split('');
  const extra = 'abcdefghijklmnopqrstuvwxyz';
  const fillers = Math.min(2, Math.max(0, 10 - letters.length));
  for (let i = 0; i < fillers; i++) {
    let c = extra[rng.int(26)];
    // 尽量不重复正确字母造成“多张同字母卡”的困惑
    let guard = 0;
    while (letters.includes(c) && guard++ < 10) c = extra[rng.int(26)];
    letters.push(c);
  }
  return rng.shuffle(letters);
}

/** 题型中文名。 */
export const TYPE_NAMES: Record<QuizType, string> = {
  en2cn: '看英文，选中文',
  listen: '听英文，选中文',
  cn2en: '看中文，选英文',
  spell: '用字母卡拼单词',
};

/** 与另一种题型“换一种”的策略：识义题出错后优先换拼词。 */
export function switchType(from: QuizType, rng: Rng): QuizType {
  if (from === 'spell') return rng.next() < 0.5 ? 'en2cn' : 'cn2en';
  return 'spell';
}
