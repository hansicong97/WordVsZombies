import { describe, expect, it } from 'vitest';
import { drawWords, SAMPLE_LEVEL } from '../src/level';
import { judge, type Entry } from '../src/quiz';
import { Rng } from '../src/rng';
import { acceptMakeup, starsForRound, summarize, type RoundScore } from '../src/scoring';
import { Battle } from '../src/sim';
import { SunQuestions } from '../src/sunQuestions';
import type { Question, WordPair } from '../src/types';

const pool = drawWords(SAMPLE_LEVEL, new Rng(12));
function answer(word: WordPair, status: 'correct' | 'hinted' | 'revealed' = 'correct'): Entry {
  return {
    word,
    type: 'en2cn',
    first: status === 'correct' ? 'correct' : 'wrong',
    final: status,
  };
}
function round(log: Entry[]): RoundScore {
  return { mode: 'sun', log, pool, planes: 0, win: true, makeup: [] };
}
function respond(q: Question): Entry {
  const right = q.type === 'en2cn' ? q.word.cn : q.word.en;
  return { word: q.word, type: q.type, ...judge(q, right, false) };
}

describe('战术星与学习星', () => {
  it('首轮先问遍六词，持续按任意同一键都达不到四词首答', () => {
    for (let seed = 1; seed <= 50; seed++) {
      for (let key = 0; key < 4; key++) {
        const questions = new SunQuestions(pool, SAMPLE_LEVEL.words, new Rng(seed));
        const log: Entry[] = [];
        for (let i = 0; i < 36; i++) {
          const q = questions.next();
          const entry = { word: q.word, type: q.type, ...judge(q, q.options[key], false) };
          if (entry.first === 'wrong') questions.noteWrong(q.word);
          log.push(entry);
        }
        expect(summarize(pool, log.slice(0, 6)).missing).toHaveLength(0);
        expect(summarize(pool, log).firstCorrect).toBeLessThanOrEqual(2);
        expect(starsForRound(round(log))).toBe(2);
      }
    }
  });

  it('六个不同词全部作答且四词首次独立答对，纠正及重复不补首答', () => {
    const log = pool.slice(0, 4).map((word) => answer(word));
    const game = round(log);
    log.push(answer(pool[4], 'hinted'), answer(pool[4]), answer(pool[4]));
    expect(starsForRound(game)).toBe(2);
    log.push(answer(pool[5], 'revealed'));
    expect(starsForRound(game)).toBe(3);
    expect(summarize(pool, log).words.map((r) => r.status)).toEqual([
      'first',
      'first',
      'first',
      'first',
      'corrected',
      'retry',
    ]);
    log[3] = answer(pool[3], 'revealed');
    log.push(answer(pool[3]));
    expect(starsForRound(game)).toBe(2);
    expect(starsForRound({ ...game, pool: [...pool.slice(0, 5), pool[0]] })).toBe(2);
  });

  it('经典只看独立答对题数，救场只扣战术星，未通关不发星', () => {
    const game = round(Array.from({ length: 6 }, () => answer(pool[0])));
    game.mode = 'classic';
    expect(starsForRound(game)).toBe(3);
    expect(starsForRound({ ...game, planes: 1 })).toBe(2);
    expect(starsForRound({ ...game, win: false })).toBe(0);
  });

  it('清场后补答只按冻结的题序接受一次，保留未提交的提示，不能混入错词纠正', () => {
    const questions = new SunQuestions(pool, SAMPLE_LEVEL.words, new Rng(3));
    const log = Array.from({ length: 4 }, () => respond(questions.next()));
    const makeupQuestions = [questions.next(), questions.next()];
    const game = { ...round(log), makeupQuestions, hintedId: makeupQuestions[0].word.id };
    const [a, b] = makeupQuestions.map(respond);
    expect(acceptMakeup(game, log[0])).toBeUndefined();
    expect(acceptMakeup(game, b)).toBeUndefined();
    expect(acceptMakeup({ ...game, win: false }, a)).toBeUndefined();
    expect(acceptMakeup({ ...game, mode: 'classic' }, a)).toBeUndefined();
    expect(acceptMakeup(game, a)?.final).toBe('hinted');
    expect(acceptMakeup(game, a)).toBeUndefined();
    expect(starsForRound(game)).toBe(2);
    expect(acceptMakeup(game, b)?.first).toBe('correct');
    expect(acceptMakeup(game, b)).toBeUndefined();
    expect(starsForRound(game)).toBe(3);
    expect(log).toHaveLength(4);
    expect(game.makeup).toHaveLength(2);
    expect(summarize(pool, [...log, ...game.makeup]).firstCorrect).toBe(5);
  });
});

describe('战斗中的重复作答奖励', () => {
  it('同词换向仍按战场间隔，暂停和错答不加阳光，等满七秒恢复全额', () => {
    const battle = new Battle(SAMPLE_LEVEL, 'sun');
    battle.startWave();
    expect(battle.awardAnswer(answer(pool[0], 'revealed'))).toBe(0);
    expect(battle.awardAnswer({ ...answer(pool[0]), type: 'cn2en' })).toBe(10);
    expect(battle.awardAnswer(answer(pool[1]))).toBe(25);
    expect(battle.awardAnswer(answer(pool[2], 'hinted'))).toBe(10);
    battle.paused = true;
    for (let f = 0; f < 420; f++) battle.update(1 / 60);
    expect(battle.awardAnswer(answer(pool[0]))).toBe(0);
    battle.paused = false;
    for (let f = 0; f < 419; f++) battle.update(1 / 60);
    expect(battle.independentReward(pool[0].id)).toBe(10);
    battle.update(1 / 60);
    expect(battle.awardAnswer(answer(pool[0]))).toBe(25);
    expect(battle.sunEarned).toBe(70);
    expect(battle.sun).toBe(SAMPLE_LEVEL.startSun + 70);
  });

  it('经典同词答题仍按原奖励', () => {
    const battle = new Battle(SAMPLE_LEVEL);
    battle.startWave();
    expect(battle.awardAnswer(answer(pool[0]))).toBe(25);
    expect(battle.awardAnswer(answer(pool[0]))).toBe(25);
    expect(battle.awardAnswer(answer(pool[0], 'hinted'))).toBe(10);
  });
});
