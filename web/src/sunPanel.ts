import { judge, type Entry } from './quiz';
import { newSeed, Rng } from './rng';
import { sfx } from './sfx';
import { SunQuestions } from './sunQuestions';
import type { Question, WordPair } from './types';
import { $, actions, button, esc, icon } from './ui';

/** 在战场下方持续出题。换题由战斗帧驱动，暂停时保留题目和反馈。 */
export function sunPanel(
  root: HTMLElement,
  pool: WordPair[],
  bank: WordPair[],
  record: (entry: Entry) => number,
  independentReward: (id: string) => number,
) {
  const rng = new Rng(newSeed());
  const questions = new SunQuestions(pool, bank, rng);
  let q = questions.next();
  let hinted = false;
  let delay = 0;
  let shownReward = 0;
  root.innerHTML = `<div class="sun-prompt" aria-live="polite"></div>
    <div class="sun-options"></div>
    <div class="sun-tools">${button('hint', '提示')}${button('reveal', '不会')}</div>
    <div class="sun-feedback" role="status">先答完 6 词，首次独立答对 4 词得学习星</div>`;
  const prompt = $('.sun-prompt', root),
    options = $('.sun-options', root),
    feedback = $('.sun-feedback', root),
    hint = $<HTMLButtonElement>('[data-do=hint]', root);

  function draw() {
    hinted = false;
    hint.disabled = false;
    const en = q.type === 'en2cn';
    shownReward = independentReward(q.word.id);
    prompt.innerHTML = `<span>${icon('sun')} ${en ? '选中文' : '选英文'} · <b>+${shownReward}</b></span>
      <h2>${esc(en ? q.word.en : q.word.cn)}</h2>`;
    options.innerHTML = q.options
      .map((option, i) => button('opt' + i, `<small>${i + 1}</small>${esc(option)}`))
      .join('');
  }
  function handle(action: string) {
    if (root.inert || delay > 0) return;
    const choices = [...options.querySelectorAll('button')];
    const right = q.options.indexOf(q.type === 'en2cn' ? q.word.cn : q.word.en);
    if (action === 'hint') {
      hinted = true;
      hint.disabled = true;
      const wrong = choices.filter((_, i) => i !== right);
      for (const el of rng.shuffle(wrong).slice(0, 2)) el.disabled = true;
      $('span', prompt).innerHTML = icon('sun') + ' 二选一 · +10';
      return;
    }
    const pick = Number(action.slice(3));
    const reveal = action === 'reveal';
    if (!reveal && (!choices[pick] || choices[pick].disabled)) return;
    const { word, type } = q;
    const outcome = judge(q, reveal ? '' : q.options[pick], hinted);
    delay = outcome.final === 'revealed' ? 0.75 : 0.25;
    const amount = record({ word, type, ...outcome });
    if (outcome.first === 'wrong') questions.noteWrong(word);
    choices[right].classList.add('right');
    if (!amount && !reveal) choices[pick].classList.add('wrong');
    if (amount) sfx.correct();
    else sfx.wrong();
    feedback.classList.toggle('miss', !amount);
    feedback.innerHTML = `${amount ? icon('tick') : '记一记'} ${esc(word.en)} · ${esc(word.cn)}
      ${amount ? `<b>${icon('sun')} +${amount}</b>` : ''}`;
  }
  draw();
  actions(root, handle);
  return {
    /** 清场时仍保留已出的题及提示状态，后续只补本局尚未提交的词。 */
    remaining(count: number) {
      const tasks: Question[] = [];
      if (count && delay <= 0) tasks.push(q);
      while (tasks.length < count) tasks.push(questions.next());
      return {
        makeupQuestions: tasks,
        hintedId: count && delay <= 0 && hinted ? q.word.id : undefined,
      };
    },
    answer: (i: number) => handle('opt' + i),
    update(dt: number) {
      if (delay <= 0) {
        if (!hinted && shownReward !== independentReward(q.word.id)) {
          shownReward = independentReward(q.word.id);
          $('b', prompt).textContent = '+' + shownReward;
        }
        return;
      }
      delay -= dt;
      if (delay <= 0) {
        q = questions.next();
        feedback.prepend('上题　');
        draw();
      }
    },
  };
}
