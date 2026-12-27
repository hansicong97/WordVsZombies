import { afterEach, describe, expect, it, vi } from 'vitest';
import { aimedCell, coverSpot, incoming, nextSpeed, readSpeed } from '../src/battleAid';
import { LEVELS } from '../src/level';
import { Battle } from '../src/sim';

describe('战场触控辅助', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('速度循环包含慢速，设置仅接受支持的值', () => {
    let saved = '9';
    vi.stubGlobal('localStorage', {
      getItem: () => saved,
      setItem: (_: string, val: string) => (saved = val),
    });
    expect(readSpeed()).toBe(1);
    expect(nextSpeed(1)).toBe(2);
    expect(nextSpeed(2)).toBe(0.75);
    expect(readSpeed()).toBe(0.75);
    expect(nextSpeed(0.75)).toBe(1);
  });
  it('触摸略偏时只吸附外沿，不跨路、不改鼠标落点', () => {
    expect(aimedCell(154, 50, 3, true)).toEqual([0, 0]);
    expect(aimedCell(1003, 280, 3, true)).toEqual([2, 8]);
    expect(aimedCell(154, 50, 3, false)).toBeNull();
    expect(aimedCell(154, -1, 3, true)).toBeNull();
    expect(aimedCell(140, 100, 3, true)).toBeNull();
  });
  it('来敌倒计时按速度调整，快种优先守没有射手的来敌路', () => {
    const b = new Battle(LEVELS[0]);
    expect(coverSpot(b)).toEqual([1, 0]);
    b.startWave();
    expect(incoming(b, 0.75)).toBe('4秒后 · 2路');
    expect(incoming(b, 2)).toBe('2秒后 · 2路');
    const last = new Battle(LEVELS[8]);
    expect(coverSpot(last)).toEqual([2, 0]);
    last.plantAt(2, 0, 'sprout');
    expect(coverSpot(last)).toEqual([0, 0]);
  });
});
