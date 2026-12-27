import type { Ability, AnswerOutcome, BattleMode, QuizType, WordPair } from './types';
import { abilityOf } from './types';
import type { Course } from './course';

export const abilities: Ability[] = ['sense', 'spell'];

/** 旧版可能仅有汇总。保留没有对应题次的基数，不能用它推断连续复测。 */
export interface EarlierStat {
  attempts: number;
  firstCorrect: number;
  correctDays: string[];
  lastDay: string;
  lastFinal: 'correct' | 'hinted' | 'revealed' | 'wrong';
  nextDue: string;
}
export interface AbilityStat extends EarlierStat {
  /** 1 = 初学，2 = 通过一次到期复测，3 = 通过两次。失误后归零。 */
  streak: number;
  lastAt?: number;
  masteredAt?: string;
  earlier?: EarlierStat;
}
export interface WordRecord {
  en: string;
  cn: string;
  sense: AbilityStat;
  spell: AbilityStat;
}
export interface LevelStat {
  best: number;
  plays: number;
  wins: number;
}
export interface StudyContext {
  mode?: BattleMode | 'practice' | 'makeup' | 'daily';
  session?: string;
  previewed?: boolean;
}
export interface Attempt extends Pick<AnswerOutcome, 'first' | 'final'>, StudyContext {
  key: string;
  id: string;
  day: string;
  type: QuizType;
  at?: number;
  /** 区分误选和主动揭示，不保留用户键入的内容。 */
  misclick?: boolean;
}
export interface Profile {
  version: 1;
  records: Record<string, WordRecord>;
  levels: Record<string, LevelStat>;
  history?: Attempt[];
  motion?: boolean;
  importedBank: Record<number, WordPair[]> | null;
  course?: Course;
  campaign?: string;
  /** 两种词包各自替换，冒险选择单独记录。旧备份没有此字段。 */
  contentEdits?: Partial<Record<'importedBank' | 'course' | 'campaign', number>>;
  legacy?: { unlocked: number; mode: string };
  pendingPractice: WordPair[] | null;
  /** 单词移出短练后也保留修改时间，阻止旧备份重新加入。 */
  practiceEdits?: Record<string, number>;
  previewDays?: Record<string, string>;
}

export function today(): string {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((v) => String(v).padStart(2, '0'))
    .join('-');
}
export function addDays(day: string, n: number): string {
  // 学习日取本地日历。加减天数用 UTC 避免夏令时切换。
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function emptyStat(day: string): AbilityStat {
  return {
    attempts: 0,
    firstCorrect: 0,
    correctDays: [],
    lastDay: day,
    lastFinal: 'wrong',
    nextDue: day,
    streak: 0,
  };
}
export function newRecord({ en, cn }: WordPair, day: string): WordRecord {
  return { en, cn, sense: emptyStat(day), spell: emptyStat(day) };
}

const intervals = [1, 3, 7];

/** 实时记录和导入重算走同一条路径。独立题数、当天首次和到期复测分开计算。 */
export function applyAttempt(stat: AbilityStat, h: Attempt) {
  const initial = !stat.attempts;
  const firstToday = initial || stat.lastDay < h.day;
  const daily = firstToday && !h.previewed;
  const due = !initial && stat.nextDue <= h.day;
  const retest = daily && due;
  const correct = h.first === 'correct';
  const corrected =
    h.final === 'correct' && (!correct || (!firstToday && stat.lastFinal !== 'correct'));
  stat.attempts++;
  if (correct) stat.firstCorrect++;
  // 部分旧汇总晚于逐题历史时，保留汇总的进度。
  if (!initial && h.day < stat.lastDay) return { daily: false, retest: false, corrected: false };

  if (!correct) {
    stat.streak = 0;
    stat.nextDue = h.final === 'revealed' ? h.day : addDays(h.day, 1);
  } else {
    if (daily) stat.correctDays.push(h.day);
    if (initial || retest) {
      stat.streak = initial ? 1 : Math.min(3, Math.max(1, stat.streak) + 1);
      stat.nextDue = addDays(h.day, intervals[stat.streak - 1]);
      if (stat.streak === 3) stat.masteredAt ??= h.day;
    } else if (corrected || due) {
      // 当天纠正或看过预览的到期词，明日再独立测试。
      stat.nextDue = addDays(h.day, 1);
    }
  }
  stat.lastDay = h.day;
  stat.lastFinal = h.final;
  stat.lastAt = h.at;
  return { daily, retest, corrected };
}

export function compareAttempts(a: Attempt, b: Attempt): number {
  // 旧题次没有时间可用时，同日先计失败，避免把纠正误算成第一次就会。
  return (
    a.day.localeCompare(b.day) ||
    (a.at ?? 0) - (b.at ?? 0) ||
    Number(a.first === 'correct') - Number(b.first === 'correct') ||
    a.key.localeCompare(b.key)
  );
}

export function baseline(day: string, earlier?: EarlierStat): AbilityStat {
  if (!earlier) return emptyStat(day);
  return { ...earlier, correctDays: [...earlier.correctDays], earlier, streak: 0 };
}

/** 家长页只统计逐题记录。合并后顺序可能变化，每次打开时按实际时间重新判断资格。 */
export function weeklyStats(data: Profile) {
  const end = today(),
    start = addDays(end, -6);
  const stats = {
    attempts: 0,
    correct: 0,
    daily: 0,
    dailyCorrect: 0,
    retests: 0,
    retestCorrect: 0,
    mastered: 0,
    hinted: 0,
    revealed: 0,
    misclicks: 0,
    corrected: 0,
  };
  const firstMastery = new Map<string, string>();
  const replay = new Map<string, AbilityStat>();
  for (const h of data.history ?? []) {
    if (h.day > end) continue;
    const ability = abilityOf(h.type);
    const key = ability + ':' + h.id;
    const s = replay.get(key) ?? baseline(h.day, data.records[h.id][ability].earlier);
    replay.set(key, s);
    const { daily, retest, corrected } = applyAttempt(s, h);
    if (s.masteredAt && !firstMastery.has(h.id)) firstMastery.set(h.id, s.masteredAt);
    if (h.day < start) continue;
    stats.attempts++;
    const right = h.first === 'correct';
    if (right) stats.correct++;
    if (daily) stats.daily++;
    if (daily && right) stats.dailyCorrect++;
    if (retest) stats.retests++;
    if (retest && right) stats.retestCorrect++;
    if (corrected) stats.corrected++;
    if (h.final === 'hinted') stats.hinted++;
    if (h.misclick) stats.misclicks++;
    else if (h.final === 'revealed') stats.revealed++;
  }
  stats.mastered = [...firstMastery.values()].filter((day) => day >= start).length;
  return stats;
}
