import { QuestionDirector } from './quiz';
import type { Rng } from './rng';
import type { Question, WordPair } from './types';

/** 阳光连答只出双向选择题。同一个词每次再现时换个方向。 */
export class SunQuestions {
  private director: QuestionDirector;
  private queue: WordPair[];
  private pending = new Map<string, WordPair>();
  private directions = new Map<string, 'en2cn' | 'cn2en'>();
  private last = '';
  private inserted = false;
  private initialPositions: number[];

  constructor(
    private pool: WordPair[],
    bank: WordPair[],
    private rng: Rng,
  ) {
    this.director = new QuestionDirector(pool, bank, rng);
    this.queue = [...pool];
    // 六道首答从双份位置袋中无放回抽取，任何同一按键最多命中两词。
    this.initialPositions = rng.shuffle([0, 1, 2, 3, 0, 1, 2, 3]).slice(0, pool.length);
  }

  noteWrong(word: WordPair): void {
    if (word.id === this.last) this.pending.set(word.id, word);
  }

  next(): Question {
    if (!this.queue.length) {
      this.queue = this.rng.shuffle([...this.pool]);
      if (this.queue[0].id === this.last) this.queue.push(this.queue.shift()!);
    }
    // 两道常规题之间最多插入一个错词。若刚好轮到该词，直接消耗常规题位。
    const retry =
      !this.initialPositions.length &&
      !this.inserted &&
      [...this.pending.values()].find((w) => w.id !== this.last);
    const word = retry || this.queue[0];
    this.inserted = word.id !== this.queue[0].id;
    if (!this.inserted) this.queue.shift();
    this.pending.delete(word.id);
    this.last = word.id;

    const type = this.directions.get(word.id) ?? this.rng.pick(['en2cn', 'cn2en'] as const);
    this.directions.set(word.id, type === 'en2cn' ? 'cn2en' : 'en2cn');
    const q = this.director.buildWith(word, type);
    const position = this.initialPositions.pop();
    if (position !== undefined && q.options.length === 4) {
      const i = q.options.indexOf(type === 'en2cn' ? word.cn : word.en);
      [q.options[i], q.options[position]] = [q.options[position], q.options[i]];
    }
    return q;
  }
}
