import type { WordPair } from './types';
import { canonicalWord } from './words';

export type Course = {
  title: string;
  units: { grade: string; term: string; unit: string; words: WordPair[] }[];
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

function label(value: unknown, name: string): string {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
  if (typeof value !== 'string' || !value.trim()) throw Error(name + '应为非空文字或编号');
  return value.trim();
}

/** 单元内部应能双向出题。不同单元可以重复练同一个词，也可分别教授同形词的不同释义。 */
export function parseCourse(data: unknown): Course {
  if (!isObject(data) || typeof data.title !== 'string' || !data.title.trim())
    throw Error('请填写单元词包名称 title');
  if (!Array.isArray(data.units) || !data.units.length)
    throw Error('请在 units 中添加至少一个单元');
  const names = new Set<string>();
  const units = data.units.map((item: unknown, index) => {
    const prefix = '第 ' + (index + 1) + ' 个单元';
    if (!isObject(item)) throw Error(prefix + '格式有误');
    const grade = label(item.grade, prefix + '的年级');
    const term = label(item.term, prefix + '的学期');
    const unit = label(item.unit, prefix + '的单元名');
    const key = JSON.stringify([grade, term, unit]);
    if (names.has(key)) throw Error(prefix + '与同一年级、学期下的其他单元重名');
    names.add(key);
    if (!Array.isArray(item.words) || !item.words.length) throw Error(prefix + '至少需要一个词');
    const english = new Set<string>(),
      meanings = new Set<string>();
    const words = item.words.map((w: unknown, i) => {
      const where = prefix + '第 ' + (i + 1) + ' 词';
      if (!isObject(w) || typeof w.en !== 'string' || !/^[a-z]{1,16}$/i.test(w.en.trim()))
        throw Error(where + '的英文应为 1–16 个字母');
      if (typeof w.cn !== 'string' || !w.cn.trim() || w.cn.trim().length > 8)
        throw Error(where + '的释义应为 1–8 字');
      const word = canonicalWord({ en: w.en.trim(), cn: w.cn });
      if (w.id !== undefined && w.id !== word.id) throw Error(where + '的编号与词义不符');
      if (english.has(word.en.toLowerCase())) throw Error(where + '与本单元已有英文重复');
      if (meanings.has(word.cn)) throw Error(where + '与本单元已有释义重复');
      english.add(word.en.toLowerCase());
      meanings.add(word.cn);
      return word;
    });
    return { grade, term, unit, words };
  });
  return { title: data.title.trim(), units };
}

export function validCampaign(
  key: string,
  course?: Course,
  bank?: Record<number, WordPair[]> | null,
) {
  if (key === 'builtin') return true;
  if (typeof key !== 'string') return false;
  if (/^legacy:[1-4]$/.test(key)) return !!bank?.[Number(key.slice(7))];
  return /^unit:(0|[1-9]\d*)$/.test(key) && !!course?.units[Number(key.slice(5))];
}
