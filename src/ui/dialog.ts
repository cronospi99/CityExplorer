/**
 * Conversation bubble.
 *
 * Two rules from the classroom shape this component:
 *  1. A wrong answer never ends the turn — the option locks, the explanation
 *     appears, and the student tries again. Failure has to be cheap.
 *  2. The bubble can be minimised so the student can walk the route and come
 *     back to the *same* question. Looking things up is the exercise.
 */

import { GRAMMAR_TAG_LABEL } from '../game/grammar';
import type { Npc } from '../game/quests';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

export interface DialogHandlers {
  onCorrect(npc: Npc, firstTry: boolean): void;
  onWrong(npc: Npc): void;
  onHint(npc: Npc): void;
  onMinimize(npc: Npc): void;
  onClose(): void;
}

const TAG_LABEL: Record<string, string> = {
  ...GRAMMAR_TAG_LABEL,
  directions: 'giving directions',
  prepositions: 'prepositions of place',
};

export class Dialog {
  current: Npc | null = null;
  open = false;
  minimized = false;

  constructor(private handlers: DialogHandlers) {
    $('dBack').onclick = () => this.close();
    $('dNext').onclick = () => this.close();
    $('dMap').onclick = () => {
      if (!this.current) return;
      this.minimized = true;
      this.open = false;
      $('dialog').classList.remove('on');
      const pill = $('resumePill');
      pill.textContent = `💬 Continue talking to ${this.current.name}`;
      pill.style.display = 'block';
      this.handlers.onMinimize(this.current);
    };
    $('resumePill').onclick = () => {
      if (this.current) this.show(this.current);
    };
    $('dHint').onclick = () => {
      const npc = this.current;
      if (!npc || (npc.done && !npc.practice)) return;
      npc.quest.hintUsed = true;
      const ex = $('dExplain');
      ex.innerHTML = npc.quest.hint;
      ex.classList.add('on', 'hintbox');
      this.handlers.onHint(npc);
    };
  }

  show(npc: Npc): void {
    this.current = npc;
    this.open = true;
    this.minimized = false;
    $('dialog').classList.add('on');
    $('resumePill').style.display = 'none';
    $('dNpcFace').textContent = npc.face;
    $('dNpcName').textContent = npc.name;
    $('dNpcRole').textContent = npc.role;
    $('dTag').textContent = TAG_LABEL[npc.quest.tag] ?? npc.quest.tag;
    this.render(npc);
  }

  private render(npc: Npc): void {
    const q = npc.quest;
    const wrap = $('dChoices');
    const ex = $('dExplain');
    ex.classList.remove('on', 'hintbox');
    ex.innerHTML = '';
    $<HTMLButtonElement>('dNext').hidden = true;
    // A grammar citizen never runs out of questions: once helped they switch
    // to practice mode and keep dealing, so they are still worth talking to.
    const finished = npc.done && !npc.practice;
    $<HTMLButtonElement>('dHint').hidden = finished;

    if (finished) {
      $('dQuestion').innerHTML = `✅ You already helped me — thanks, legend! ${
        q.target
          ? `Now I know where <b>${q.target.name}</b> is! ${q.target.emoji}`
          : 'My English is better now! 💪'
      }`;
      wrap.innerHTML = '';
      return;
    }

    $('dQuestion').innerHTML = npc.done
      ? `🔁 <b>Practice round ${npc.round}</b> — let's keep going!<br>${q.q}`
      : q.q;
    wrap.innerHTML = '';
    for (const option of q.options) {
      const btn = document.createElement('button');
      btn.className = 'choice';
      btn.type = 'button';
      btn.textContent = option;
      if (q.locked?.includes(option)) {
        btn.classList.add('wrong');
        btn.disabled = true;
      }
      btn.onclick = () => {
        if (btn.disabled) return;
        q.attempts = (q.attempts ?? 0) + 1;
        if (option === q.correct) {
          wrap.querySelectorAll('button').forEach((b) => (b.disabled = true));
          btn.classList.add('correct');
          ex.innerHTML = q.explain;
          ex.classList.add('on');
          ex.classList.remove('hintbox');
          this.handlers.onCorrect(npc, q.attempts === 1 && !q.hintUsed);
          setTimeout(() => ($<HTMLButtonElement>('dNext').hidden = false), 900);
        } else {
          btn.classList.add('wrong');
          btn.disabled = true;
          (q.locked ??= []).push(option);
          ex.innerHTML = `${q.explain}<br>💪 Don't give up — try again!`;
          ex.classList.add('on');
          ex.classList.remove('hintbox');
          this.handlers.onWrong(npc);
        }
      };
      wrap.appendChild(btn);
    }
  }

  /** Re-render in place (used after a correct answer restores the "done" text). */
  refresh(): void {
    if (this.current && this.open) this.render(this.current);
  }

  close(): void {
    $('dialog').classList.remove('on');
    $('resumePill').style.display = 'none';
    this.open = false;
    this.minimized = false;
    this.current = null;
    this.handlers.onClose();
  }
}
