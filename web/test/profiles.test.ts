import { afterEach, describe, expect, it, vi } from 'vitest';
import { Store } from '../src/store';
import { flushStorage } from '../src/persistence';

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => map.set(key, value),
    key: (index: number) => [...map.keys()][index],
  };
}

describe('本机学生', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('在本标签锁定学生，切换或改名不改已有学生的设置键', async () => {
    const local = fakeStorage(),
      tab = fakeStorage();
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', tab);
    const primary = await import('../src/profiles');
    expect(primary.studentKey('wvz-round')).toBe('wvz-round');
    primary.saveStudent(' 小溪 ', true);
    expect(() => primary.saveStudent('小溪')).toThrow();
    expect(() => primary.saveStudent('  ')).toThrow();
    const id = primary.saveStudent('新同学');
    primary.selectStudent(id);
    vi.resetModules();
    const child = await import('../src/profiles');
    expect(child.studentName()).toBe('新同学');
    expect(child.studentKey('wvz-round')).toBe('wvz-round:' + id);
    expect(child.studentKey('wvz-mode')).not.toBe('wvz-mode');
    expect(child.studentKey('wvz-sound')).not.toBe('wvz-sound');
    local.setItem('wvz-student', 'default');
    vi.resetModules();
    expect((await import('../src/profiles')).studentId).toBe(id);
    expect(child.students()).toHaveLength(2);
    expect(() => child.selectStudent('missing')).toThrow();
  });

  it('新学生不读取或回写旧档，保存失败时不能继续切换', async () => {
    const local = fakeStorage();
    local.setItem(
      'wvz-web-v1',
      '{"version":1,"records":{},"levels":{"L1":{"wins":1,"best":3,"plays":1}}}',
    );
    vi.stubGlobal('localStorage', local);
    const s = new Store('separate');
    expect(s.levelStat('L1')).toBeNull();
    s.finishLevel('L2', 1, true);
    expect(new Store().levelStat('L2')).toBeNull();
    expect(new Store().levelStat('L1')?.best).toBe(3);
    expect(JSON.parse(s.exportBackup('小溪')).owner).toEqual({ id: 'separate', name: '小溪' });
    s.failStorage();
    expect(await flushStorage(s)).toBe(false);
  });
});
