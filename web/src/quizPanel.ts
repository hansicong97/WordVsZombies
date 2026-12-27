import { $, actions, button, esc, icon, pic, toast } from './ui';
import { speak, stopSpeech } from './speech';
import { sfx } from './sfx';
import { judge, reward, type Entry } from './quiz';
import type { Question, WordPair } from './types';
import { TYPE_NAMES } from './words';

export function ask(
  root: HTMLElement,
  q: Question,
  bank: WordPair[],
  progress: string,
  record: (e: Entry) => void,
  next: (choice?: string) => void,
  battle = false,
  priority?: number,
  assisted = false,
  onHint?: () => void,
) {
  stopSpeech();
  const { word } = q;
  let type = q.type;
  let heard = false;
  const spell = type === 'spell',
    english = type === 'en2cn' || type === 'listen';
  const letters = word.en.toLowerCase();
  let value = '',
    hint = assisted,
    deck = false,
    done = false;
  const picked: number[] = [];
  const start = performance.now();
  let submitted = 0;
  root.innerHTML = `<div class="paper quiz">
    <div class="quizHead"><b>${battle ? '答题支援' : '单词挑战'}　${progress}</b><small>${battle ? '战斗已冻结' : '不限时'}</small></div>
    <div class="prompt">${TYPE_NAMES[type]}</div>
    <h1>${type === 'listen' ? '听音选词' : esc(english ? word.en : word.cn)}</h1>
    ${type === 'listen' ? `<div class="listen-tools">${button('listen', icon('sound') + '播放', 'green')}${button('text', '改看文字', 'link')}</div>` : ''}
    <div class="response"></div><footer></footer></div>`;
  const response = $('.response', root),
    foot = $('footer', root);
  function draw() {
    if (spell) {
      const keys = deck ? [q.cards.join('')] : ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
      response.innerHTML = `<div class="slots" aria-live="polite"></div>
        <div class="keyboard ${deck ? 'cards' : ''}">${keys.map((row) => `<div>${[...row].map((c, i) => button('letter-' + (deck ? i : c), c, 'key')).join('')}</div>`).join('')}</div>`;
    } else
      response.innerHTML = `<div class="options">${q.options.map((v, i) => button('opt' + i, `<small>${i + 1}</small>${esc(v)}`)).join('')}</div>`;
    if (type === 'listen' && !heard)
      for (const option of response.querySelectorAll('button')) option.disabled = true;
    foot.innerHTML = `${hint ? `<b class="hint">${english ? esc(word.cn[0]) + '…' : esc(word.en[0]) + '… · ' + letters.length + ' 个字母'}</b>` : button('hint', '提示', 'link')}
      ${spell ? `${deck ? '' : button('deck', '候选字母', 'link')}${button('del', icon('del'), '', '退格')}${button('submit', '确认', 'green')}` : ''}
      ${button('reveal', '看答案', 'link')}`;
    if (spell) refresh();
  }
  function useText(failed: boolean) {
    if (done || type !== 'listen' || !response.isConnected) return;
    stopSpeech();
    type = 'en2cn';
    $('.prompt', root).textContent = TYPE_NAMES[type];
    $('h1', root).textContent = word.en;
    $('.listen-tools', root).remove();
    draw();
    if (failed) toast('本机英语语音不可用，已换成文字题');
  }
  function playWord() {
    const play = $('[data-do=listen]', root);
    play.textContent = '播放中…';
    speak(
      word.en,
      () => useText(true),
      () => {
        if (done || type !== 'listen' || !play.isConnected) return;
        heard = true;
        play.innerHTML = icon('sound') + '重播';
        for (const option of response.querySelectorAll('button')) option.disabled = false;
      },
    );
  }
  function refresh() {
    $('.slots', root).innerHTML = [...letters]
      .map((_, i) => `<b class="${i === value.length ? 'cursor' : ''}">${value[i] ?? ''}</b>`)
      .join('');
    $<HTMLButtonElement>('[data-do=submit]', root).disabled = value.length !== letters.length;
    $<HTMLButtonElement>('[data-do=del]', root).disabled = !value;
    if (deck)
      root
        .querySelectorAll<HTMLButtonElement>('.key')
        .forEach((el, i) => (el.disabled = picked.includes(i)));
  }
  function add(char: string, index: number) {
    if (value.length >= letters.length) return;
    if (deck) {
      if (index < 0 || picked.includes(index)) return;
      picked.push(index);
    }
    value += char;
    refresh();
  }
  function submit(v: string) {
    if (done || performance.now() - start < 180) return;
    if (v && type === 'listen' && !heard) return;
    stopSpeech();
    done = true;
    submitted = performance.now();
    const outcome = judge({ word, type }, v, hint || deck);
    const good = outcome.final !== 'revealed';
    const other = bank.find((w) => (english ? w.cn === v : w.en === v));
    const line = good
      ? outcome.first === 'correct'
        ? '独立答对！'
        : '借助提示答对了'
      : '记住这一对';
    record({ word, type, ...outcome });
    if (good) sfx.correct();
    else sfx.wrong();
    const comparison = other && !spell ? esc(other.en) + ' · ' + esc(other.cn) : esc(v);
    const controls =
      battle && outcome.first === 'correct'
        ? `<footer>${priority != null ? button('quick', '齐射第 ' + (priority + 1) + ' 路', 'gold') : ''}${button('next', '选路支援', priority == null ? 'gold' : '')}${button('keep', '留到稍后', 'link')}</footer>`
        : button('next', '继续' + icon('next'), 'gold');
    const mismatch = spell && !good && v ? letters.split('').findIndex((c, i) => v[i] !== c) : -1;
    $('.quiz', root).innerHTML =
      `<div class="feedback ${good ? 'good' : 'again'}">${pic(good ? 'sprout' : 'slow')}
      <h3>${line}${battle && good ? '　+' + reward(outcome) + ' ' + icon('sun') : ''}</h3>
      <h1>${esc(word.en)} · ${esc(word.cn)}</h1>
      ${!good ? `<p>${v ? '你的答案　' + comparison + (mismatch >= 0 ? '，第 ' + (mismatch + 1) + ' 个字母应为 ' + letters[mismatch] : '') : '已看答案，稍后再练'}</p>` : ''}
      ${button('pronounce', icon('sound') + '发音', 'link')}${controls} </div>`;
    $('button.gold', root).focus({ preventScroll: true });
  }
  function handle(action: string) {
    if (done) {
      if (action === 'pronounce') {
        speak(word.en, () => toast('本机英语语音不可用，请看词对练习'));
        return;
      }
      if (
        ['next', 'keep', 'quick'].includes(action) &&
        performance.now() - submitted > 300 &&
        root.isConnected
      ) {
        stopSpeech();
        done = false;
        root.onclick = null;
        document.onkeydown = null;
        next(action);
      }
      return;
    }
    if (action === 'listen' && type === 'listen') return playWord();
    if (action === 'text') return useText(false);
    if (action === 'hint') {
      onHint?.();
      hint = true;
      draw();
    }
    if (action === 'deck') {
      onHint?.();
      deck = true;
      const typed = value;
      value = '';
      for (const c of typed) {
        const idx = q.cards.findIndex((letter, i) => letter === c && !picked.includes(i));
        if (idx === -1) break;
        picked.push(idx);
        value += c;
      }
      draw();
    }
    if (action === 'del') {
      value = value.slice(0, -1);
      picked.pop();
      refresh();
    }
    if (action.startsWith('letter-')) {
      const id = action.slice(7);
      add(deck ? q.cards[+id] : id, +id);
    }
    if (action === 'submit' && value.length === letters.length) submit(value);
    if (action.startsWith('opt')) submit(q.options[Number(action.slice(3))]);
    if (action === 'reveal') submit('');
  }
  draw();
  actions(root, handle);
  document.onkeydown = (e) => {
    if (e.isComposing || e.keyCode === 229 || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.repeat) {
      if (e.key === 'Enter' || e.key === ' ') e.preventDefault();
      return;
    }
    const k = e.key.toLowerCase();
    if (done && k === 'enter' && document.activeElement?.tagName !== 'BUTTON') {
      e.preventDefault();
      handle('next');
    } else if (!done && !spell && /^[1-4]$/.test(k)) handle('opt' + (+k - 1));
    else if (!done && spell) {
      if (/^[a-z]$/.test(k))
        add(
          k,
          q.cards.findIndex((c, i) => c === k && !picked.includes(i)),
        );
      if (k === 'backspace') {
        e.preventDefault();
        handle('del');
      }
      if (k === 'enter' && value.length === letters.length) {
        e.preventDefault();
        handle('submit');
      }
    }
  };
}
