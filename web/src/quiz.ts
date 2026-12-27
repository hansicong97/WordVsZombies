import type { Question, QuizType, WordPair, WaveDef, AnswerOutcome } from './types';
import { makeCards, makeOptions, switchType } from './words';
import { Rng } from './rng';

export type Task = { word: WordPair; type: QuizType };
export type Entry = Task & AnswerOutcome;
export class QuestionDirector {
  private misses: Task[] = [];
  private last = '';
  constructor(
    readonly pool: WordPair[],
    private bank: WordPair[],
    private rng: Rng,
  ) {}
  plan(waves: WaveDef[]) {
    const order = [...this.pool, ...this.bank.filter((w) => !this.pool.some((p) => p.id === w.id))];
    let n = 0;
    return waves.map((w) =>
      w.questionSlots.map((slot) => ({
        slot,
        word: order[n++ % order.length],
        type: this.rng.pick(slot.types),
      })),
    );
  }
  noteWrong(word: WordPair, type: QuizType) {
    this.misses.push({ word, type });
  }
  takeRecycle() {
    const i = this.misses.findIndex((x) => x.word.id !== this.last);
    if (i >= 0) {
      const [m] = this.misses.splice(i, 1);
      return { word: m.word, failedType: m.type };
    }
  }
  // 末两题只在本局预览词中换型，隔一道题再回收。
  recall(base: Task, alternative?: Task): Task {
    if (alternative && base.word.id === this.last) base = alternative;
    const m = this.takeRecycle();
    return m
      ? { word: m.word, type: switchType(m.failedType, this.rng) }
      : { word: base.word, type: switchType(base.type, this.rng) };
  }
  buildWith(word: WordPair, type: QuizType, all: WordPair[] = this.bank): Question {
    this.last = word.id;
    const field = type === 'en2cn' || type === 'listen' ? 'cn' : 'en';
    const candidates = all.filter(
      (w) => w.en.toLowerCase() !== word.en.toLowerCase() && w.cn !== word.cn,
    );
    const options = type === 'spell' ? [] : makeOptions(word[field], candidates, field, this.rng, []);
    if (options.length < 4) type = 'spell';
    return {
      word,
      type,
      options,
      cards: type === 'spell' ? makeCards(word.en.toLowerCase(), this.rng) : [],
    };
  }
}
export function judge(q: Task, value: string, assisted: boolean): AnswerOutcome {
  const correct =
    q.type === 'en2cn' || q.type === 'listen'
      ? value === q.word.cn
      : value.toLowerCase() === q.word.en.toLowerCase();
  if (!correct) return { first: 'wrong', final: 'revealed', wrongPick: value };
  if (assisted) return { first: 'wrong', final: 'hinted' };
  return { first: 'correct', final: 'correct' };
}
export const reward = (out: AnswerOutcome) =>
  out.first === 'correct' ? 25 : out.final === 'hinted' ? 10 : 0;
export const misses = (entries: Entry[]) =>
  Array.from(
    new Map(entries.filter((e) => e.first === 'wrong').map((e) => [e.word.id, e.word])).values(),
  );
