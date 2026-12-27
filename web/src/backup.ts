import { abilityOf, type Ability, type WordPair } from './types';
import { parseCourse, validCampaign } from './course';
import { canonicalWord, parseOldBank, validateOldBank, wordId } from './words';
import {
  abilities,
  applyAttempt,
  baseline,
  compareAttempts,
  type AbilityStat,
  type Attempt,
  type EarlierStat,
  type Profile,
  type WordRecord,
} from './learning';

const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
// 仅接受四位年份范围内的时间，不能让异常编辑戳污染后续正常写入。
export const MAX_TIMESTAMP = Date.UTC(9999, 11, 31, 23, 59, 59, 999);
const timestamp = (n: number) => count(n) && n <= MAX_TIMESTAMP;
const date = (d: string) => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || d < '0001' || d >= '9999')
    return false;
  const t = Date.parse(d + 'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().startsWith(d);
};
const dictionary = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
const pair = (w: WordPair | WordRecord, id: string) =>
  w &&
  typeof w.en === 'string' &&
  /^[a-z]{1,16}$/i.test(w.en) &&
  typeof w.cn === 'string' &&
  w.cn.trim().length > 0 &&
  w.cn.length <= 8 &&
  (w.en.toLowerCase() === id || wordId(w) === id);
const validSummary = (s: EarlierStat) =>
  s &&
  count(s.attempts) &&
  count(s.firstCorrect) &&
  s.attempts >= s.firstCorrect &&
  ['correct', 'hinted', 'revealed', 'wrong'].includes(s.lastFinal) &&
  date(s.lastDay) &&
  date(s.nextDue) &&
  Array.isArray(s.correctDays) &&
  s.correctDays.length <= s.firstCorrect &&
  s.correctDays.every(date) &&
  new Set(s.correctDays).size === s.correctDays.length;
const validStat = (s: AbilityStat) =>
  validSummary(s) &&
  count(s.streak) &&
  (s.lastAt === undefined || timestamp(s.lastAt)) &&
  (s.masteredAt === undefined || date(s.masteredAt)) &&
  (!s.earlier || validSummary(s.earlier));
const isWord = (w: WordPair) => w && pair(w, w.id);
const isOptionalBool = (value: unknown) => value === undefined || typeof value === 'boolean';
const validAttempt = (h: Attempt, p: Profile) =>
  h &&
  typeof h.key === 'string' &&
  h.key.length > 0 &&
  h.key.length <= 128 &&
  date(h.day) &&
  typeof h.id === 'string' &&
  Object.prototype.hasOwnProperty.call(p.records, h.id) &&
  ['en2cn', 'cn2en', 'spell', 'listen'].includes(h.type) &&
  ['correct', 'wrong'].includes(h.first) &&
  ['correct', 'hinted', 'revealed'].includes(h.final) &&
  // 旧版允许首答错误后重试答对，仍然不是独立首答。
  (h.first === 'wrong' || h.final === 'correct') &&
  (h.at === undefined || timestamp(h.at)) &&
  isOptionalBool(h.previewed) &&
  isOptionalBool(h.misclick) &&
  (h.mode === undefined || ['classic', 'sun', 'practice', 'makeup', 'daily'].includes(h.mode)) &&
  (h.session === undefined || (typeof h.session === 'string' && h.session.length <= 128));

export function validProfile(p: Profile): boolean {
  if (!p || p.version !== 1 || !dictionary(p.records) || !isOptionalBool(p.motion)) return false;
  const ids = new Set<string>();
  for (const [id, w] of Object.entries(p.records)) {
    if (!pair(w, id) || !abilities.every((a) => validStat(w[a])) || ids.has(wordId(w)))
      return false;
    ids.add(wordId(w));
  }
  if (
    p.levels !== undefined &&
    (!dictionary(p.levels) ||
      !Object.entries(p.levels).every(
        ([id, l]) =>
          /^L\d+$/.test(id) &&
          l &&
          count(l.best) &&
          l.best <= 3 &&
          count(l.wins) &&
          count(l.plays) &&
          l.wins <= l.plays,
      ))
  )
    return false;
  if (p.history !== undefined && !Array.isArray(p.history)) return false;
  const keys = new Set<string>();
  const counts = new Map<AbilityStat, { correct: number; wrong: number }>();
  for (const h of p.history ?? []) {
    if (!validAttempt(h, p) || keys.has(h.key)) return false;
    keys.add(h.key);
    const stat = p.records[h.id][abilityOf(h.type)];
    const n = counts.get(stat) ?? { correct: 0, wrong: 0 };
    n[h.first]++;
    if (n.correct > stat.firstCorrect || n.wrong > stat.attempts - stat.firstCorrect) return false;
    counts.set(stat, n);
  }
  if (
    p.pendingPractice != null &&
    (!Array.isArray(p.pendingPractice) || !p.pendingPractice.every(isWord))
  )
    return false;
  for (const entries of [p.previewDays, p.practiceEdits]) {
    if (entries === undefined) continue;
    if (
      !dictionary(entries) ||
      !Object.entries(entries).every(
        ([id, v]) =>
          /^[a-z]{1,16}(:[\s\S]{1,8})?$/.test(id) &&
          (entries === p.previewDays ? date(v as string) : timestamp(v as number)),
      )
    )
      return false;
  }
  if (
    p.legacy &&
    (!count(p.legacy.unlocked) ||
      p.legacy.unlocked > 4 ||
      p.legacy.unlocked < 1 ||
      !['choice', 'spell'].includes(p.legacy.mode))
  )
    return false;
  const bank = p.importedBank;
  if (
    bank != null &&
    (!dictionary(bank) ||
      Object.keys(bank).length !== 4 ||
      validateOldBank({ levels: bank }) ||
      !Object.values(bank).every((list) => Array.isArray(list) && list.every(isWord)))
  )
    return false;
  if (
    p.contentEdits !== undefined &&
    (!dictionary(p.contentEdits) ||
      !Object.entries(p.contentEdits).every(
        ([field, time]) =>
          ['importedBank', 'course', 'campaign'].includes(field) && timestamp(time),
      ))
  )
    return false;
  try {
    const course = p.course === undefined ? undefined : parseCourse(p.course);
    return p.campaign === undefined || validCampaign(p.campaign, course, bank);
  } catch {
    return false;
  }
}

/** 词包与战役来源各取最近一次显式修改。避免旧备份把另一套词包的同序号单元误选中。 */
function mergeContent(sources: Profile[], result: Profile) {
  const catalogs = sources.map((p) => ({
    course: p.course && parseCourse(p.course),
    importedBank: p.importedBank && parseOldBank({ levels: p.importedBank }),
    campaign: p.campaign,
    contentEdits: p.contentEdits,
  }));
  const newest = (field: 'course' | 'importedBank' | 'campaign') => {
    const candidates = catalogs.filter((p) => p[field] != null);
    // 两个设备可能在同一毫秒选中不同词包的 unit:0，编号本身不足以打破平局。
    const tieKey = (p: (typeof catalogs)[number]) => {
      if (field === 'campaign' && p.campaign?.startsWith('unit:'))
        return JSON.stringify([p.campaign, p.course]);
      if (field === 'campaign' && p.campaign?.startsWith('legacy:'))
        return JSON.stringify([p.campaign, p.importedBank]);
      return JSON.stringify(p[field]);
    };
    candidates.sort((a, b) => {
      const diff = (b.contentEdits?.[field] ?? 0) - (a.contentEdits?.[field] ?? 0);
      if (diff) return diff;
      const left = tieKey(a),
        right = tieKey(b);
      return left === right ? 0 : left > right ? -1 : 1;
    });
    const owner = candidates[0];
    if (owner) (result.contentEdits ??= {})[field] = owner.contentEdits?.[field] ?? 0;
    return owner;
  };
  result.contentEdits = {};
  const bank = newest('importedBank')?.importedBank;
  result.importedBank = bank ?? null;
  const course = newest('course')?.course;
  if (course) result.course = course;
  const selection = newest('campaign');
  if (selection?.campaign) {
    const key = selection.campaign;
    const replaced = key.startsWith('unit:')
      ? JSON.stringify(selection.course) !== JSON.stringify(course)
      : key.startsWith('legacy:') &&
        JSON.stringify(selection.importedBank) !== JSON.stringify(bank);
    result.campaign = replaced ? 'builtin' : key;
  }
}

/** 旧档汇总减去有据可查的逐题记录。缺少先后顺序时不推断曾经掌握。 */
function earlier(s: AbilityStat, entries: Attempt[]): EarlierStat | undefined {
  const attempts = s.attempts - entries.length;
  if (!attempts) return;
  const correct = entries.filter((h) => h.first === 'correct');
  const firstCorrect = s.firstCorrect - correct.length;
  if (s.earlier && s.earlier.attempts === attempts && s.earlier.firstCorrect === firstCorrect)
    return s.earlier;
  const seen = new Set(correct.map((h) => h.day));
  const correctDays = firstCorrect
    ? s.correctDays
        .filter((d) => !seen.has(d))
        .sort()
        .slice(-firstCorrect)
    : [];
  const lastDay = entries.reduce((day, h) => (h.day < day ? h.day : day), s.lastDay);
  return {
    attempts,
    firstCorrect,
    correctDays,
    lastDay,
    lastFinal: entries.length ? 'wrong' : s.lastFinal,
    nextDue: entries.length ? lastDay : s.nextDue,
  };
}
function mergeEarlier(a?: EarlierStat, b?: EarlierStat): EarlierStat | undefined {
  if (!a || !b) return a ?? b;
  const firstCorrect = Math.max(a.firstCorrect, b.firstCorrect);
  const recent = [a, b].sort(
    (x, y) =>
      y.lastDay.localeCompare(x.lastDay) ||
      x.nextDue.localeCompare(y.nextDue) ||
      y.lastFinal.localeCompare(x.lastFinal),
  )[0];
  return {
    ...recent,
    attempts: Math.max(a.attempts, b.attempts),
    firstCorrect,
    correctDays: [...new Set([...a.correctDays, ...b.correctDays])].sort().slice(-firstCorrect),
  };
}

function mergePractice(sources: Profile[], result: Profile) {
  const pending = new Map<string, WordPair>();
  const edits: Record<string, number> = {};
  const previews: Record<string, string> = {};
  const legacy = new Map<string, { day: string; count: number }>();
  for (const p of sources) {
    const words = new Map((p.pendingPractice ?? []).map((w) => [wordId(w), canonicalWord(w)]));
    const records = new Map(Object.values(p.records).map((r) => [wordId(r), r]));
    for (const id of new Set([
      ...words.keys(),
      ...records.keys(),
      ...Object.keys(p.practiceEdits ?? {}),
    ])) {
      const time = p.practiceEdits?.[id] ?? 0;
      const w = words.get(id);
      if (edits[id] > time) continue;
      if (time) {
        // 新版按显式修改时间合并，同时修改时清除优先。
        if (edits[id] === time && w) continue;
      } else {
        // 原版没有编辑戳，迁移后的 0 也表示时间未知。按该词自己的作答进度判断：
        // 只有实际练过、各项均已纠正且已退出队列，才构成清除证据。
        const rec = records.get(id);
        const tried = rec ? abilities.map((a) => rec[a]).filter((s) => s.attempts > 0) : [];
        if (!w && (!tried.length || tried.some((s) => s.lastFinal !== 'correct'))) continue;
        const day = tried.reduce((d, s) => (s.lastDay > d ? s.lastDay : d), '');
        const count = tried.reduce((n, s) => n + s.attempts, 0);
        const prev = legacy.get(id);
        // 同日缺少时分秒，用答题次数区分前后；若仍不确定，保留短练项。
        if (
          prev &&
          (day < prev.day ||
            (day === prev.day && (count < prev.count || (count === prev.count && !w))))
        )
          continue;
        legacy.set(id, { day, count });
      }
      edits[id] = time;
      if (w) pending.set(id, w);
      else pending.delete(id);
    }
    for (const [id, day] of Object.entries(p.previewDays ?? {}))
      if (!previews[id] || previews[id] < day) previews[id] = day;
  }
  result.practiceEdits = edits;
  result.previewDays = previews;
  result.pendingPractice = pending.size
    ? [...pending.values()].sort((a, b) => edits[a.id] - edits[b.id] || a.id.localeCompare(b.id))
    : null;
}

function sameAttempt(a: Attempt, b: Attempt): boolean {
  return (
    a.id === b.id &&
    a.day === b.day &&
    a.type === b.type &&
    a.first === b.first &&
    a.final === b.final &&
    a.at === b.at &&
    a.session === b.session &&
    a.mode === b.mode &&
    !!a.previewed === !!b.previewed &&
    !!a.misclick === !!b.misclick
  );
}

/** 启动和导入使用相同的词义迁移、编号去重和题次重放。只在成功后交给 Store。 */
export function mergeProfiles(local: Profile, incoming?: Profile): Profile {
  const sources = incoming ? [local, incoming] : [local];
  const result: Profile = {
    ...local,
    levels: { ...local.levels },
    records: {},
    pendingPractice: null,
    importedBank: null,
  };
  mergeContent(sources, result);
  const history = new Map<string, Attempt>();
  for (const p of sources) {
    if (
      p.legacy &&
      (!result.legacy ||
        p.legacy.unlocked > result.legacy.unlocked ||
        (p.legacy.unlocked === result.legacy.unlocked && p.legacy.mode > result.legacy.mode))
    )
      result.legacy = p.legacy;
    for (const [id, l] of Object.entries(p.levels ?? {})) {
      const prev = result.levels[id] ?? l;
      result.levels[id] = {
        best: Math.max(prev.best, l.best),
        plays: Math.max(prev.plays, l.plays),
        wins: Math.max(prev.wins, l.wins),
      };
    }
    const byAbility = new Map<AbilityStat, Attempt[]>();
    for (const h of p.history ?? []) {
      const rec = p.records[h.id];
      const entry = { ...h, id: wordId(rec) };
      const prev = history.get(h.key);
      if (prev && !sameAttempt(entry, prev)) throw Error('同一题次编号对应不同记录，未更改进度');
      history.set(h.key, entry);
      const stat = rec[abilityOf(h.type)];
      const list = byAbility.get(stat) ?? [];
      list.push(entry);
      byAbility.set(stat, list);
    }
    for (const record of Object.values(p.records)) {
      const { en, cn, id } = canonicalWord(record);
      const current = result.records[id];
      const stats = (a: Ability) => {
        const s = record[a];
        const old = earlier(s, byAbility.get(s) ?? []);
        const day = current && current[a].lastDay < s.lastDay ? current[a].lastDay : s.lastDay;
        return baseline(day, mergeEarlier(current?.[a].earlier, old));
      };
      result.records[id] = {
        en: current && current.en < en ? current.en : en,
        cn,
        sense: stats('sense'),
        spell: stats('spell'),
      };
    }
  }
  result.history = [...history.values()].sort(compareAttempts);
  for (const h of result.history) applyAttempt(result.records[h.id][abilityOf(h.type)], h);
  mergePractice(sources, result);
  return result;
}

export function normalizeProfile(profile: Profile): Profile {
  return mergeProfiles(profile);
}
