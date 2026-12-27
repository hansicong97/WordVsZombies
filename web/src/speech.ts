/** 只接收浏览器明确标为本机的英语语音。不回退到浏览器默认语音。 */
let cancelCurrent: (() => void) | undefined;

export function stopSpeech(): void {
  cancelCurrent?.();
}

export function speak(text: string, onFailure: () => void, onPlayed?: () => void): void {
  stopSpeech();
  let synth: SpeechSynthesis | undefined;
  let utterance: SpeechSynthesisUtterance | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = true;

  function finish(status: 'played' | 'failed' | 'stopped') {
    if (!active) return;
    active = false;
    cancelCurrent = undefined;
    clearTimeout(timer);
    synth?.removeEventListener?.('voiceschanged', findVoice);
    if (utterance && status !== 'played') {
      try {
        synth?.cancel();
      } catch {
        // 部分环境暴露合成接口，但拒绝播放及取消。
      }
    }
    if (status === 'failed') onFailure();
    if (status === 'played') onPlayed?.();
  }

  function findVoice() {
    if (!active || utterance) return;
    try {
      synth = window.speechSynthesis;
      if (!synth || !window.SpeechSynthesisUtterance) return finish('failed');
      const voices = synth.getVoices();
      const voice = voices.find((v) => v.localService === true && /^en(?:[-_]|$)/i.test(v.lang));
      if (!voice) {
        if (voices.length || !synth.addEventListener) return finish('failed');
        // 冷启动时语音列表可能尚未就绪。最多等待一小段时间，不阻塞文字作答。
        if (timer === undefined) {
          timer = setTimeout(() => finish('failed'), 800);
          synth.addEventListener('voiceschanged', findVoice);
        }
        return;
      }
      clearTimeout(timer);
      utterance = new window.SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = 0.85;
      utterance.onend = () => finish('played');
      utterance.onerror = () => finish('failed');
      timer = setTimeout(() => finish('failed'), 6000);
      synth.speak(utterance);
    } catch {
      finish('failed');
    }
  }
  cancelCurrent = () => finish('stopped');
  findVoice();
}
