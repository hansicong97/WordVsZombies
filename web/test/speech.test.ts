import { afterEach, describe, expect, it, vi } from 'vitest';
import { judge, QuestionDirector } from '../src/quiz';
import { Rng } from '../src/rng';
import { speak, stopSpeech } from '../src/speech';
import { abilityOf } from '../src/types';
import { SAMPLE_WORDS } from '../src/words';

const local = { lang: 'en-GB', localService: true };
const remote = { lang: 'en-US', localService: false };
const other = { lang: 'zh-CN', localService: true };
function engine(voices: (typeof local)[]) {
  vi.useFakeTimers();
  const api = Object.assign(new EventTarget(), {
    getVoices: vi.fn(() => voices),
    speak: vi.fn((_u: SpeechSynthesisUtterance) => {}),
    cancel: vi.fn(),
  });
  vi.stubGlobal('window', {
    speechSynthesis: api,
    SpeechSynthesisUtterance: class {
      constructor(readonly text: string) {}
    },
  });
  return api;
}
afterEach(() => {
  stopSpeech();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('听英文选中文', () => {
  it('听音识义使用中文选项，提示不会变成独立首答', () => {
    const word = SAMPLE_WORDS[0];
    const bank = [...SAMPLE_WORDS, { ...word, id: 'book:预订', cn: '预订' }];
    const q = new QuestionDirector([word], bank, new Rng(12)).buildWith(word, 'listen');
    expect(q.type).toBe('listen');
    expect(abilityOf(q.type)).toBe('sense');
    expect(new Set(q.options).size).toBe(4);
    expect(q.options).toContain(word.cn);
    expect(q.options).not.toContain('预订');
    expect(judge(q, word.cn, false).first).toBe('correct');
    expect(judge(q, word.cn, true).final).toBe('hinted');
    expect(judge(q, word.en, false).first).toBe('wrong');
  });

  it('只使用本地英语音色，播放结束才通知可以作答', () => {
    const api = engine([remote, other, local]);
    const failed = vi.fn(),
      played = vi.fn();
    speak('book', failed, played);
    const u = api.speak.mock.calls[0][0];
    expect(u.voice).toBe(local);
    expect(u.lang).toBe(local.lang);
    expect(u.text).toBe('book');
    expect(played).not.toHaveBeenCalled();
    u.onend?.call(u, {} as SpeechSynthesisEvent);
    vi.runAllTimers();
    expect(played).toHaveBeenCalledOnce();
    expect(failed).not.toHaveBeenCalled();
  });

  it('缺失语音 API、没有本地英语音色、调用抛错时均允许回退', () => {
    const failed = vi.fn();
    vi.stubGlobal('window', {});
    speak('book', failed);
    const api = engine([remote, other]);
    speak('book', failed);
    expect(api.speak).not.toHaveBeenCalled();
    api.getVoices.mockReturnValue([local]);
    api.speak.mockImplementation(() => {
      throw new Error('unavailable');
    });
    speak('book', failed);
    vi.runAllTimers();
    expect(failed).toHaveBeenCalledTimes(3);
  });

  it('允许延迟就绪，播放出错或长时间无响应都只降级一次', () => {
    const api = engine([]);
    const failed = vi.fn();
    speak('apple', failed);
    expect(api.speak).not.toHaveBeenCalled();
    api.getVoices.mockReturnValue([local]);
    api.dispatchEvent(new Event('voiceschanged'));
    expect(api.speak).toHaveBeenCalledOnce();
    const u = api.speak.mock.calls[0][0];
    u.onerror?.call(u, {} as SpeechSynthesisErrorEvent);
    vi.runAllTimers();
    expect(failed).toHaveBeenCalledOnce();
    speak('apple', failed);
    vi.advanceTimersByTime(6000);
    expect(failed).toHaveBeenCalledTimes(2);
    api.getVoices.mockReturnValue([]);
    speak('apple', failed);
    vi.advanceTimersByTime(800);
    expect(failed).toHaveBeenCalledTimes(3);
  });

  it('重播、退出、等待音色时离开均屏蔽过期回调', () => {
    const api = engine([local]);
    const failed = vi.fn(),
      played = vi.fn();
    speak('book', failed, played);
    speak('book', failed, played);
    stopSpeech();
    expect(api.cancel).toHaveBeenCalledTimes(2);
    for (const [u] of api.speak.mock.calls) {
      u.onerror?.call(u, {} as SpeechSynthesisErrorEvent);
      u.onend?.call(u, {} as SpeechSynthesisEvent);
    }
    api.getVoices.mockReturnValue([]);
    speak('book', failed, played);
    stopSpeech();
    api.getVoices.mockReturnValue([local]);
    api.dispatchEvent(new Event('voiceschanged'));
    vi.runAllTimers();
    expect(api.speak).toHaveBeenCalledTimes(2);
    expect(failed).not.toHaveBeenCalled();
    expect(played).not.toHaveBeenCalled();
  });
});
