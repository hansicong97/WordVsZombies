import { describe, expect, it } from 'vitest';
import { drawWords, LEVELS } from '../src/level';
import { Rng } from '../src/rng';
import { SunQuestions } from '../src/sunQuestions';

describe('阳光连答出题', () => {
  it.each(LEVELS)('$id 只循环预览词，每轮换向，四个选项互异且包含答案', (level) => {
    const rng = new Rng(77);
    const pool = drawWords(level, rng);
    const questions = new SunQuestions(pool, level.words, rng);
    const previous = new Map<string, string>();
    let last = '';
    for (let round = 0; round < 8; round++) {
      const seen = new Set<string>();
      for (let i = 0; i < pool.length; i++) {
        const { word, type, options } = questions.next();
        expect(word.id).not.toBe(last);
        expect(['en2cn', 'cn2en']).toContain(type);
        expect(type).not.toBe(previous.get(word.id));
        expect(options).toHaveLength(4);
        expect(new Set(options).size).toBe(4);
        expect(options).toContain(type === 'en2cn' ? word.cn : word.en);
        previous.set(word.id, type);
        seen.add(word.id);
        last = word.id;
      }
      expect(seen).toEqual(new Set(pool.map((w) => w.id)));
    }
  });

  it('错词隔一道题优先再练，跨轮也不连续出同一个词', () => {
    const rng = new Rng(27);
    const pool = drawWords(LEVELS[0], rng);
    const questions = new SunQuestions(pool, LEVELS[0].words, rng);
    for (let i = 0; i < pool.length - 1; i++) questions.next();
    const miss = questions.next();
    questions.noteWrong(miss.word);
    expect(questions.next().word).not.toBe(miss.word);
    const retry = questions.next();
    expect(retry.word).toBe(miss.word);
    expect(retry.type).not.toBe(miss.type);
    expect(questions.next().word).not.toBe(miss.word);
  });

  it('持续答错时仍覆盖所有词，不会困在两道错题之间', () => {
    const rng = new Rng(89);
    const pool = drawWords(LEVELS[8], rng);
    const questions = new SunQuestions(pool, LEVELS[8].words, rng);
    const seen = new Set<string>();
    let last = '';
    for (let i = 0; i < 240; i++) {
      const { word } = questions.next();
      expect(word.id).not.toBe(last);
      last = word.id;
      questions.noteWrong(word);
      seen.add(word.id);
      // 任意连续 24 题至少有 12 道常规题，必覆盖一整轮。
      if ((i + 1) % 24 === 0) {
        expect(seen).toEqual(new Set(pool.map((w) => w.id)));
        seen.clear();
      }
    }
  });
});
