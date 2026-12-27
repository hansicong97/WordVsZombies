import { describe, it, expect, vi, afterEach } from 'vitest';
import { parseCourse } from '../src/course';
import { Store, importKind, validProfile } from '../src/store';
import { parseOldBank } from '../src/words';

const unit = { grade: 3, term: ' 上学期 ', unit: 1, words: [{ en: ' Pen ', cn: ' 围栏 ' }] };
const raw = {
  title: ' 课后练习 ',
  units: [unit, { ...unit, unit: '文具', words: [{ en: 'pen', cn: '钢笔' }] }],
};
const course = parseCourse(raw);
const pairs = [{ en: 'lake', cn: '湖' }];
const old = parseOldBank({ levels: { 1: pairs, 2: pairs, 3: pairs, 4: pairs } });

describe('单元词包校验', () => {
  it('数字和文字标题统一为去掉两端空白的字符串，词义按释义分开', () => {
    expect(importKind(raw)).toBe('course');
    expect(course.title).toBe('课后练习');
    expect(course.units[0]).toEqual({
      grade: '3', term: '上学期', unit: '1', words: [{ id: 'pen:围栏', en: 'Pen', cn: '围栏' }],
    });
    expect(course.units[1].words[0].id).toBe('pen');
    expect(parseCourse(course)).toEqual(course);
    const s = new Store();
    s.importCourse(course);
    expect(s.allWords().filter((w) => w.en.toLowerCase() === 'pen')).toHaveLength(2);
  });

  it('拒绝空词包、空单元、错误标签、重复名称和单元内有歧义的词条', () => {
    for (const bad of [
      null, [], {}, { ...raw, title: '  ' }, { ...raw, units: [] },
      { ...raw, units: [unit, { ...unit, grade: '3', unit: '1' }] },
      ...[
        { grade: true }, { term: '' }, { unit: -1 }, { words: [] }, { words: ['pen'] },
        { words: [{ en: 'longerthansixteen', cn: '测试' }] },
        { words: [{ en: 'apple', cn: '长度超过八个汉字呀' }] },
        { words: [{ en: 'apple', cn: ' ' }] },
        { words: [{ en: 'pen', cn: '围栏', id: 'pen' }] },
        { words: [...unit.words, { en: 'pen', cn: '笔' }] },
        { words: [...unit.words, { en: 'fence', cn: '围栏' }] },
      ].map((patch) => ({ ...raw, units: [{ ...unit, ...patch }] })),
    ]) expect(() => parseCourse(bad)).toThrow();
  });
});

describe('词包与战役来源存档', () => {
  afterEach(() => vi.useRealTimers());

  it('保留两种词包，只有替换正在使用的内容时才退回内置，重复导入保持选择', () => {
    const s = new Store();
    expect(s.selectCampaign('unit:0')).toBe(false);
    expect(s.selectCampaign('legacy:1')).toBe(false);
    s.importCourse(course);
    expect(s.selectCampaign('unit:1')).toBe(true);
    s.importOldBank(old);
    s.importCourse(course);
    expect(s.raw.campaign).toBe('unit:1');
    expect(s.selectCampaign('legacy:4')).toBe(true);
    s.importCourse({ ...course, title: '新词包' });
    expect(s.raw.campaign).toBe('legacy:4');
    expect(s.raw.importedBank).toEqual(old);
    s.selectCampaign('unit:1');
    s.record(course.units[1].words[0], 'listen', { first: 'correct', final: 'correct' }, { mode: 'daily' });
    s.importCourse({ title: '一个单元', units: [course.units[0]] });
    expect(s.raw.campaign).toBe('builtin');
    expect(s.raw.records.pen.sense.attempts).toBe(1);
    expect(s.raw.records.pen.spell.attempts).toBe(0);
    const restored = new Store();
    expect(restored.importBackup(s.exportBackup()).ok).toBe(true);
    expect(restored.raw.history).toMatchObject([{ type: 'listen', mode: 'daily' }]);
    expect(restored.raw.importedBank).toEqual(old);
  });

  it('拒绝不匹配的来源键、异常课程与篡改的词义编号，不保存半份备份', () => {
    const s = new Store();
    s.importOldBank(old);
    s.importCourse(course);
    s.selectCampaign('unit:1');
    const before = structuredClone(s.raw);
    for (const key of ['foo', 'unit:01', 'unit:-1', 'unit:2', 'legacy:0', 'legacy:5']) {
      expect(s.selectCampaign(key)).toBe(false);
      expect(validProfile({ ...before, campaign: key })).toBe(false);
    }
    for (const bad of [
      { course: null }, { course: { ...raw, units: [] } }, { campaign: 'unit:4' },
      { contentEdits: { course: -1 } }, { campaign: 'legacy:4', importedBank: null },
      { course: { ...raw, units: [{ ...unit, words: [{ id: 'pen', en: 'pen', cn: '围栏' }] }] } },
    ]) {
      expect(s.importBackup(JSON.stringify({ ...before, ...bad })).ok).toBe(false);
      expect(s.raw).toEqual(before);
    }
  });

  it('合并按内容更新时间，各自保留较新词包与战役来源，顺序互换及多次导入一致', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 1, 12));
    const first = new Store(), second = new Store();
    first.importOldBank(old);
    first.importCourse(course);
    first.selectCampaign('unit:1');
    vi.advanceTimersByTime(500);
    second.importCourse({ title: '新版本', units: [course.units[0]] });
    second.selectCampaign('unit:0');
    const a = first.exportBackup(), b = second.exportBackup();
    for (const order of [[a, b, a], [b, a, b]]) {
      const s = new Store();
      for (const backup of order) expect(s.importBackup(backup).ok).toBe(true);
      expect(s.raw.campaign).toBe('unit:0');
      expect(s.raw.course?.title).toBe('新版本');
      expect(s.raw.importedBank).toEqual(old);
    }
  });

  it('两份备份时间与单元下标相同，导入顺序不影响战役选择', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 1, 12));
    const [a, b] = ['a', 'b'].map((title) => {
      const s = new Store();
      s.importCourse({ ...course, title });
      s.selectCampaign('unit:0');
      return s.exportBackup();
    });
    for (const order of [[a, b], [b, a]]) {
      const s = new Store();
      for (const backup of order) expect(s.importBackup(backup).ok).toBe(true);
      expect(s.raw.course?.title).toBe('b');
      expect(s.raw.campaign).toBe('unit:0');
    }
  });

  it('新词包没有指定战役时，不能把之前的单元下标自动套到新内容', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 1, 12));
    const first = new Store(), second = new Store();
    first.importCourse(course);
    first.selectCampaign('unit:1');
    vi.advanceTimersByTime(500);
    second.importCourse({ title: '新版本', units: [course.units[0]] });
    const a = first.exportBackup(), b = second.exportBackup();
    for (const order of [[a, b, a], [b, a, b]]) {
      const s = new Store();
      for (const backup of order) expect(s.importBackup(backup).ok).toBe(true);
      expect(s.raw.campaign).toBe('builtin');
      expect(s.raw.course?.title).toBe('新版本');
    }
  });
});
