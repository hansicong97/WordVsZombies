import type { Entry } from './quiz';
import type { BattleMode, Question, WordPair } from './types';

export type WordStatus = 'first' | 'corrected' | 'retry' | 'missing';

/** 战斗与补答共用词级成绩，重做题不能改写首答。 */
export function summarize(pool: WordPair[], entries: Entry[]) {
  const words = pool.map((word) => {
    const answers = entries.filter((e) => e.word.id === word.id);
    const status: WordStatus = !answers.length
      ? 'missing'
      : answers[0].first === 'correct'
        ? 'first'
        : answers.some((e) => e.final === 'correct' || e.final === 'hinted')
          ? 'corrected'
          : 'retry';
    return { word, status };
  });
  return {
    words,
    missing: words.filter((w) => w.status === 'missing').map((w) => w.word),
    firstCorrect: words.filter((w) => w.status === 'first').length,
  };
}

export type RoundScore = {
  mode: BattleMode;
  win: boolean;
  planes: number;
  pool: WordPair[];
  log: Entry[];
  makeup: Entry[];
};

export function starsForRound({ mode, win, planes, pool, log, makeup }: RoundScore): number {
  if (!win) return 0;
  const tactics = 1 + Number(planes === 0);
  if (mode === 'classic')
    return tactics + Number(log.filter((e) => e.first === 'correct').length >= 6);
  const report = summarize(pool, [...log, ...makeup]);
  const allSix = new Set(pool.map((w) => w.id)).size === 6 && !report.missing.length;
  return tactics + Number(allSix && report.firstCorrect >= 4);
}

/** 只接受下一道未提交的补题。反馈重复触发或错词短练都不能再次改星。 */
export function acceptMakeup(
  r: RoundScore & { makeupQuestions: Question[]; hintedId?: string },
  entry: Entry,
): Entry | undefined {
  const q = r.makeupQuestions[r.makeup.length];
  if (
    !r.win ||
    r.mode !== 'sun' ||
    !q ||
    q.word.id !== entry.word.id ||
    q.type !== entry.type ||
    !summarize(r.pool, [...r.log, ...r.makeup]).missing.some((w) => w.id === q.word.id)
  )
    return;
  const answer: Entry =
    r.hintedId === q.word.id && entry.first === 'correct'
      ? { ...entry, first: 'wrong', final: 'hinted' }
      : entry;
  r.makeup.push(answer);
  return answer;
}
