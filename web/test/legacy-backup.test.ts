import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Store, validProfile, type Profile } from '../src/store';
import { MAX_TIMESTAMP } from '../src/backup';
import { SAMPLE_WORDS } from '../src/words';

const book = SAMPLE_WORDS[0];
const wrong = { first: 'wrong', final: 'revealed' } as const;
const right = { first: 'correct', final: 'correct' } as const;

function oldBackup(store: Store) {
  const p = structuredClone(store.raw);
  delete p.practiceEdits;
  for (const h of p.history ?? []) {
    delete h.at;
    delete h.previewed;
    delete h.misclick;
  }
  for (const rec of Object.values(p.records)) {
    delete rec.sense.lastAt;
    delete rec.spell.lastAt;
  }
  return JSON.stringify(p);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 0, 1, 12));
});
afterEach(() => vi.useRealTimers());

describe('无编辑时间的 v1 短练队列', () => {
  it.each([0, 1, 60])('先错后对，间隔 %i 天，正反顺序及重导均不恢复已清短练', (gap) => {
    const source = new Store();
    source.record(book, 'cn2en', wrong);
    const before = oldBackup(source);
    vi.setSystemTime(new Date(2026, 0, 1 + gap, 12));
    source.record(book, 'en2cn', right);
    const after = oldBackup(source);
    for (const order of [
      [before, after],
      [after, before],
    ]) {
      const s = new Store();
      for (const backup of order) expect(s.importBackup(backup).ok).toBe(true);
      expect(s.takePendingPractice()).toBeNull();
      expect(s.reviewTasks()).toEqual([]);
      const restarted = new Store();
      expect(restarted.importBackup(s.exportBackup()).ok).toBe(true);
      expect(restarted.importBackup(before).ok).toBe(true);
      expect(restarted.takePendingPractice()).toBeNull();
      expect(restarted.raw.history).toHaveLength(2);
      vi.setSystemTime(new Date(2026, 4, 10, 12));
      expect(restarted.reviewTasks()).toMatchObject([{ word: book, reason: '已逾期' }]);
      vi.setSystemTime(new Date(2026, 0, 1 + gap, 12));
    }
  });

  it('未作答的队列项不因空档或别的词答对而丢失', () => {
    const s = new Store();
    s.setPendingPractice([book]);
    const pending = oldBackup(s);
    const unrelated = new Store();
    unrelated.record(SAMPLE_WORDS[1], 'en2cn', right);
    for (const order of [
      [pending, oldBackup(unrelated)],
      [oldBackup(unrelated), pending],
    ]) {
      const merged = new Store();
      for (const text of [...order, oldBackup(new Store())])
        expect(merged.importBackup(text).ok).toBe(true);
      expect(merged.takePendingPractice()).toEqual([book]);
      expect(merged.reviewTasks()).toMatchObject([{ word: book, reason: '错词' }]);
    }
  });

  it('后来的错误重入短练，显式移除后旧队列不再优先', () => {
    const s = new Store();
    s.record(book, 'en2cn', wrong);
    s.record(book, 'en2cn', right);
    const clear = oldBackup(s);
    s.record(book, 'spell', wrong);
    const again = oldBackup(s);
    for (const order of [
      [clear, again],
      [again, clear],
    ]) {
      const merged = new Store();
      for (const text of order) expect(merged.importBackup(text).ok).toBe(true);
      expect(merged.takePendingPractice()).toEqual([book]);
      merged.setPendingPractice(null);
      expect(merged.importBackup(again).ok).toBe(true);
      expect(merged.takePendingPractice()).toBeNull();
      merged.setPendingPractice([book]);
      expect(merged.importBackup(clear).ok).toBe(true);
      expect(merged.takePendingPractice()).toEqual([book]);
    }
  });
});

describe('备份中的编辑时间边界', () => {
  it.each(['practiceEdits', 'contentEdits'] as const)(
    '拒绝超出四位年份的 %s，仍能作答与导入',
    (field) => {
      const s = new Store();
      const original = structuredClone(s.raw);
      const p: Profile = structuredClone(s.raw);
      if (field === 'practiceEdits') p.practiceEdits = { book: 8640000000000000 };
      else p.contentEdits = { campaign: 8640000000000000 };
      expect(s.importBackup(JSON.stringify(p)).ok).toBe(false);
      expect(s.raw).toEqual(original);
      s.record(book, 'en2cn', right);
      s.selectCampaign('builtin');
      expect(validProfile(s.raw)).toBe(true);
      expect(new Store().importBackup(s.exportBackup()).ok).toBe(true);
    },
  );

  it('最大合法编辑戳后继续答题、换词包仍可恢复', () => {
    const s = new Store();
    const p: Profile = {
      ...s.raw,
      practiceEdits: { book: MAX_TIMESTAMP },
      campaign: 'builtin',
      contentEdits: { campaign: MAX_TIMESTAMP },
    };
    expect(s.importBackup(JSON.stringify(p)).ok).toBe(true);
    s.record(book, 'en2cn', wrong);
    s.record(book, 'cn2en', right);
    s.selectCampaign('builtin');
    expect(validProfile(s.raw)).toBe(true);
    const restored = new Store();
    expect(restored.importBackup(s.exportBackup()).ok).toBe(true);
    expect(restored.raw.history).toHaveLength(2);
    expect(restored.takePendingPractice()).toBeNull();
  });
});
