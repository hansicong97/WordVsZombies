import type { Ability, AnswerOutcome, QuizType, WordPair } from './types';
import { abilityOf } from './types';
import { builtinBank, canonicalWord, parseOldBank, validateOldBank, wordId } from './words';
import { parseCourse, validCampaign, type Course } from './course';
import {
  abilities,
  addDays,
  applyAttempt,
  newRecord,
  today,
  weeklyStats,
  type Attempt,
  type LevelStat,
  type Profile,
  type StudyContext,
} from './learning';
import { MAX_TIMESTAMP, mergeProfiles, normalizeProfile, validProfile } from './backup';

export {
  addDays,
  today,
  type AbilityStat,
  type Attempt,
  type LevelStat,
  type Profile,
  type StudyContext,
  type WordRecord,
} from './learning';
export { normalizeProfile, validProfile } from './backup';

const KEY = 'wvz-web-v1';
const DEFAULT_PROFILE: Profile = {
  version: 1,
  records: {},
  levels: {},
  importedBank: null,
  pendingPractice: null,
};
type Persist = (data: Profile, append: Attempt[]) => void;

export class Store {
  private data: Profile;
  private ok = true;
  private unchanged: string | null = null;
  private persist?: Persist;
  private clock = 0;

  constructor(readonly studentId = 'default') {
    this.data = studentId === 'default' ? this.load() : structuredClone(DEFAULT_PROFILE);
  }

  private load(): Profile {
    try {
      const raw = (this.unchanged = localStorage.getItem(KEY));
      if (raw === null) return structuredClone(DEFAULT_PROFILE);
      const parsed = JSON.parse(raw) as Profile;
      if (validProfile(parsed)) return normalizeProfile(parsed);
    } catch {
      /* 原档损坏或禁用了存储 */
    }
    this.ok = false;
    return structuredClone(DEFAULT_PROFILE);
  }

  attach(data: Profile, persist: Persist) {
    this.data = data;
    this.ok = true;
    this.persist = persist;
  }

  failStorage() {
    this.ok = false;
  }

  save(append: Attempt[] = []): void {
    if (!this.ok) return;
    if (this.persist) return this.persist(this.data, append);
    // 浏览器由 connectStorage 完成连接或进入临时练习，不回写 v1。
    if (this.studentId !== 'default' || typeof window !== 'undefined') return;
    try {
      if (localStorage.getItem(KEY) !== this.unchanged) return this.failStorage();
      const json = JSON.stringify(this.data);
      localStorage.setItem(KEY, json);
      this.unchanged = json;
    } catch {
      this.failStorage();
    }
  }

  get storageOk() {
    return this.ok;
  }
  get raw() {
    return this.data;
  }

  markPreviewed(words: WordPair[]) {
    const day = today(),
      previews = (this.data.previewDays ??= {});
    let changed = false;
    for (const w of words) {
      const id = wordId(w);
      if (previews[id] !== day) {
        previews[id] = day;
        changed = true;
      }
    }
    if (changed) this.save();
  }

  private timestamp(id: string): number {
    const previous = this.data.practiceEdits?.[id] ?? 0;
    return (this.clock = Math.min(
      MAX_TIMESTAMP,
      Math.max(Date.now(), this.clock + 1, previous + 1),
    ));
  }

  record(w: WordPair, type: QuizType, outcome: AnswerOutcome, context: StudyContext = {}) {
    const word = canonicalWord(w),
      id = word.id,
      day = today();
    const rec = (this.data.records[id] ??= newRecord(word, day));
    const at = this.timestamp(id);
    const h: Attempt = {
      key: at.toString(36) + '-' + Math.random().toString(36).slice(2),
      id,
      at,
      day,
      type,
      first: outcome.first,
      final: outcome.final,
      mode: context.mode,
      session: context.session,
      previewed:
        !!context.previewed ||
        this.data.previewDays?.[id] === day ||
        abilities.some((a) => rec[a].attempts > 0 && rec[a].lastDay === day),
      misclick: outcome.final === 'revealed' && !!outcome.wrongPick,
    };
    (this.data.history ??= []).push(h);
    applyAttempt(rec[abilityOf(type)], h);
    const pending = (this.data.pendingPractice ?? []).filter((item) => item.id !== id);
    if (abilities.some((a) => rec[a].attempts && rec[a].lastFinal !== 'correct'))
      pending.push(word);
    this.data.pendingPractice = pending.length ? pending : null;
    (this.data.practiceEdits ??= {})[id] = at;
    this.save([h]);
  }

  mastered(word: WordPair, ability: Ability): boolean {
    const stat = this.data.records[wordId(word)]?.[ability];
    return !!stat && stat.streak >= 3 && stat.lastFinal === 'correct';
  }

  wordStatus(word: WordPair) {
    const status = (ability: Ability): 'new' | 'mastered' | 'due' =>
      !this.data.records[wordId(word)]?.[ability].attempts
        ? 'new'
        : this.mastered(word, ability)
          ? 'mastered'
          : 'due';
    return { sense: status('sense'), spell: status('spell') };
  }

  todayReview(bank: WordPair[]) {
    return bank.filter((w) => this.dueTypes(w).length > 0);
  }

  dueTypes(w: WordPair): QuizType[] {
    const rec = this.data.records[wordId(w)],
      day = today();
    return rec
      ? abilities
          .filter((a) => rec[a].attempts && rec[a].nextDue <= day)
          .map((a) => (a === 'sense' ? 'en2cn' : 'spell'))
      : [];
  }

  /** 每个词义、能力只排一个任务。逾期优先，当日重复失误排在未复习的后面。 */
  reviewTasks(bank = this.allWords()) {
    const pending = new Set((this.data.pendingPractice ?? []).map((w) => w.id));
    const day = today();
    const tasks: { word: WordPair; type: QuizType; reason: string; due: string; at: number }[] = [];
    for (const word of new Map(bank.map((w) => [wordId(w), canonicalWord(w)])).values()) {
      const rec = this.data.records[word.id];
      const wrong = abilities.filter((a) => rec?.[a].attempts && rec[a].lastFinal !== 'correct');
      for (const a of abilities) {
        const s = rec?.[a];
        const due = !!s?.attempts && s.nextDue <= day;
        const retry = pending.has(word.id) && (wrong.length ? wrong.includes(a) : a === 'sense');
        if (!due && !retry) continue;
        const reason = [due ? (s.nextDue < day ? '已逾期' : '今日到期') : '', retry ? '错词' : '']
          .filter(Boolean)
          .join(' · ');
        tasks.push({
          word,
          type: a === 'sense' ? 'en2cn' : 'spell',
          reason,
          due: due ? s.nextDue : day,
          at: s?.lastAt ?? Date.parse(s?.lastDay ?? day),
        });
      }
    }
    return tasks
      .sort((a, b) => a.due.localeCompare(b.due) || a.at - b.at)
      .map(({ word, type, reason }) => ({ word, type, reason }));
  }

  levelStat(id: string): LevelStat | null {
    return this.data.levels[id] ?? null;
  }

  finishLevel(id: string, stars: number, win: boolean) {
    const cur = (this.data.levels[id] ??= { best: 0, plays: 0, wins: 0 });
    cur.plays++;
    if (win) cur.wins++;
    cur.best = Math.max(cur.best, stars);
    this.save();
  }

  improveBest(id: string, stars: number) {
    const cur = this.levelStat(id);
    if (cur && cur.wins && stars > cur.best) {
      cur.best = stars;
      this.save();
    }
  }

  setPendingPractice(words: WordPair[] | null) {
    const current = new Map((words ?? []).map((w) => [wordId(w), canonicalWord(w)]));
    const edits = (this.data.practiceEdits ??= {});
    const previous = (this.data.pendingPractice ?? []).map((w) => w.id);
    for (const id of new Set([...previous, ...current.keys()])) edits[id] = this.timestamp(id);
    this.data.pendingPractice = current.size ? [...current.values()] : null;
    this.save();
  }

  takePendingPractice() {
    return this.data.pendingPractice;
  }

  private contentChanged(field: 'course' | 'importedBank' | 'campaign') {
    const edits = (this.data.contentEdits ??= {});
    edits[field] = Math.min(
      MAX_TIMESTAMP,
      Math.max(Date.now(), ...Object.values(edits).map((n) => n + 1)),
    );
    if (
      (field === 'course' && this.data.campaign?.startsWith('unit:')) ||
      (field === 'importedBank' && this.data.campaign?.startsWith('legacy:'))
    ) {
      this.data.campaign = 'builtin';
      edits.campaign = edits[field];
    }
    this.save();
  }

  importOldBank(bank: Record<number, WordPair[]>) {
    const error = validateOldBank({ levels: bank });
    if (error) throw Error(error);
    const parsed = parseOldBank({ levels: bank });
    if (JSON.stringify(parsed) === JSON.stringify(this.data.importedBank)) return;
    this.data.importedBank = parsed;
    this.contentChanged('importedBank');
  }

  importCourse(course: Course) {
    const parsed = parseCourse(course);
    if (JSON.stringify(parsed) === JSON.stringify(this.data.course)) return;
    this.data.course = parsed;
    this.contentChanged('course');
  }

  selectCampaign(key: string) {
    if (!validCampaign(key, this.data.course, this.data.importedBank)) return false;
    this.data.campaign = key;
    this.contentChanged('campaign');
    return true;
  }

  allWords() {
    const words = new Map<string, WordPair>();
    for (const w of Object.values(builtinBank()).flat()) words.set(w.id, w);
    for (const w of this.data.pendingPractice ?? []) words.set(w.id, w);
    for (const [id, { en, cn }] of Object.entries(this.data.records)) words.set(id, { id, en, cn });
    for (const w of Object.values(this.data.importedBank ?? {}).flat()) words.set(w.id, w);
    for (const unit of this.data.course?.units ?? [])
      for (const w of unit.words) words.set(w.id, w);
    return [...words.values()];
  }

  recent() {
    const end = today(),
      start = addDays(end, -6);
    return (this.data.history ?? []).filter((a) => a.day >= start && a.day <= end);
  }

  weekly() {
    return weeklyStats(this.data);
  }

  exportBackup(name?: string) {
    const owner = name ? { id: this.studentId, name } : undefined;
    return JSON.stringify({ ...this.data, owner, exportedAt: new Date().toISOString() }, null, 2);
  }

  importBackup(text: string): { ok: boolean; message: string } {
    try {
      const p = JSON.parse(text) as Profile;
      if (!validProfile(p)) return { ok: false, message: '备份内容无效，未更改进度' };
      const next = mergeProfiles(this.data, p);
      if (!validProfile(next)) return { ok: false, message: '备份统计冲突，未更改进度' };
      const keys = new Set(this.data.history?.map((h) => h.key));
      const append = next.history!.filter((h) => !keys.has(h.key));
      this.data = next;
      this.save(append);
      return { ok: true, message: '备份已合并' };
    } catch (e) {
      return {
        ok: false,
        message: e instanceof Error && !(e instanceof SyntaxError) ? e.message : '备份文件读取失败',
      };
    }
  }
}

export function parseLegacySave(data: unknown): { unlocked: number; mode: string } | null {
  if (typeof data !== 'object' || data === null) return null;
  if (!('unlocked' in data || 'mode' in data)) return null;
  const unlocked = Number((data as Record<string, unknown>).unlocked ?? 1);
  const mode = String((data as Record<string, unknown>).mode ?? 'choice');
  if (!Number.isFinite(unlocked)) return null;
  return {
    unlocked: Math.max(1, Math.min(4, Math.floor(unlocked))),
    mode: mode === 'spell' ? 'spell' : 'choice',
  };
}

export function importKind(data: unknown) {
  if (!data || typeof data !== 'object') return 'unknown';
  if ('records' in data) return 'backup';
  if ('units' in data) return 'course';
  if ('levels' in data) return 'bank';
  return 'unlocked' in data || 'mode' in data ? 'legacy' : 'unknown';
}
