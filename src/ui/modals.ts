/**
 * Modal panels: vocabulary book, missions, progress report, settings.
 *
 * The progress report is the piece that turns a game into a teaching tool —
 * it answers "which language point is this student actually failing?" and
 * exports to CSV so it can go into a gradebook.
 */

import { MISSIONS } from '../game/missions';
import { GRAMMAR_TAG_LABEL } from '../game/grammar';
import { clearSave, type GameState } from '../game/state';
import { BUILDINGS } from '../world/buildings';
import { DIRECTION_PHRASES, EXTRA_PLACES, GRAMMAR_NOTES, PREPOSITIONS } from '../game/vocab';
import { sfx, setMuted } from '../core/audio';
import type { Quality } from '../render/stage';
import type { CycleSpeed } from '../render/daynight';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

const SKILL_LABEL: Record<string, string> = {
  ...GRAMMAR_TAG_LABEL,
  directions: 'Giving directions',
  prepositions: 'Prepositions of place',
};

export function openModal(id: string): void {
  $(id).classList.add('on');
}
export function closeModal(id: string): void {
  $(id).classList.remove('on');
}

export function anyModalOpen(): boolean {
  return !!document.querySelector('.modal.on');
}

/* ----------------------------- vocabulary ----------------------------- */

export function fillVocabulary(): void {
  const seen = new Set<string>();
  const places = $('placesGrid');
  const chips = [
    ...BUILDINGS.map((b) => ({ e: b.emoji, t: b.type.replace(/^an? /, '') })),
    ...EXTRA_PLACES,
  ];
  for (const p of chips) {
    if (seen.has(p.t)) continue;
    seen.add(p.t);
    places.insertAdjacentHTML('beforeend', `<div class="chip"><span>${p.e}</span>${p.t}</div>`);
  }
  const dirs = $('dirGrid');
  for (const [e, t] of DIRECTION_PHRASES)
    dirs.insertAdjacentHTML('beforeend', `<div class="chip"><span>${e}</span>${t}</div>`);
  const preps = $('prepGrid');
  for (const [e, t] of PREPOSITIONS)
    preps.insertAdjacentHTML('beforeend', `<div class="chip"><span>${e}</span>${t}</div>`);
  const gram = $('gramList');
  for (const g of GRAMMAR_NOTES) gram.insertAdjacentHTML('beforeend', `<div class="gram">${g}</div>`);
}

/* ------------------------------- missions ------------------------------ */

export function renderMissions(state: GameState): void {
  const el = $('missionList');
  el.innerHTML = '';
  for (const m of MISSIONS) {
    const value = Math.min(m.get(state), m.goal);
    const done = value >= m.goal;
    el.insertAdjacentHTML(
      'beforeend',
      `<div class="m-item${done ? ' done' : ''}">
         <span class="mk">${done ? '✅' : m.icon}</span>
         <div style="flex:1">
           <div>${m.label}</div>
           <div class="bar"><i style="width:${(value / m.goal) * 100}%"></i></div>
         </div>
         <span class="cnt">${value}/${m.goal}</span>
       </div>`,
    );
  }
}

/* -------------------------------- report ------------------------------- */

export function renderReport(state: GameState): void {
  const body = $('reportBody');
  const entries = Object.entries(state.skills).filter(([, s]) => s.asked > 0);
  if (!entries.length) {
    body.innerHTML =
      '<div class="rep-empty">No answers yet. Talk to the citizens with a ❓ above their head, then come back.</div>';
    return;
  }
  entries.sort((a, b) => a[1].firstTry / a[1].asked - b[1].firstTry / b[1].asked);
  const rows = entries.map(([tag, s]) => {
    const pct = Math.round((s.firstTry / s.asked) * 100);
    return `<div class="rep-row">
        <div class="rep-name">${SKILL_LABEL[tag] ?? tag}</div>
        <div class="rep-bar"><i class="${pct < 60 ? 'warn' : ''}" style="width:${pct}%"></i></div>
        <div class="rep-num">${pct}% first try<br>${s.correct}/${s.asked} solved</div>
      </div>`;
  });
  const minutes = Math.round(state.playtime / 60);
  rows.push(
    `<div class="rep-row">
       <div class="rep-name">Session</div>
       <div class="rep-bar"><i style="width:100%"></i></div>
       <div class="rep-num">${state.found.size} places<br>${minutes} min played</div>
     </div>`,
  );
  body.innerHTML = rows.join('');
}

function reportCsv(state: GameState): string {
  const lines = ['language_point,asked,solved,first_try,hints_used,first_try_accuracy'];
  for (const [tag, s] of Object.entries(state.skills)) {
    const pct = s.asked ? ((s.firstTry / s.asked) * 100).toFixed(1) : '0.0';
    lines.push(`"${SKILL_LABEL[tag] ?? tag}",${s.asked},${s.correct},${s.firstTry},${s.hints},${pct}`);
  }
  lines.push(`"TOTAL XP",${state.score},,,,`);
  lines.push(`"Places discovered",${state.found.size},,,,`);
  lines.push(`"Citizens helped",${state.helped.size},,,,`);
  lines.push(`"Minutes played",${Math.round(state.playtime / 60)},,,,`);
  return lines.join('\n');
}

function download(name: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* -------------------------------- wiring ------------------------------- */

export interface ModalOptions {
  state: GameState;
  onQuality(q: Quality): void;
  onCycleSpeed(speed: CycleSpeed): void;
  onSetHour(hour: number): void;
  onResetProgress(): void;
}

export function wireModals(opts: ModalOptions): void {
  document.querySelectorAll<HTMLElement>('[data-close]').forEach((btn) => {
    btn.onclick = () => {
      sfx.click();
      closeModal(btn.dataset.close!);
    };
  });

  document.querySelectorAll<HTMLElement>('.acc-btn').forEach((btn) => {
    btn.onclick = () => {
      const body = $(btn.dataset.acc!);
      const wasOpen = body.classList.contains('open');
      document.querySelectorAll('.acc-body').forEach((b) => b.classList.remove('open'));
      document.querySelectorAll('.acc-btn').forEach((b) => b.classList.remove('open'));
      if (!wasOpen) {
        body.classList.add('open');
        btn.classList.add('open');
      }
      sfx.click();
    };
  });

  $('btnExportReport').onclick = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    download(`city-explorer-report-${stamp}.csv`, reportCsv(opts.state));
  };

  $('btnResetProgress').onclick = () => {
    if (!confirm('Reset all progress for this browser? This cannot be undone.')) return;
    clearSave();
    opts.onResetProgress();
  };

  const qualitySeg = $('qualitySeg');
  qualitySeg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = () => {
      qualitySeg.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      opts.onQuality(b.dataset.q as Quality);
      localStorage.setItem('city-explorer:quality', b.dataset.q!);
    };
  });

  const cycleSeg = $('cycleSeg');
  cycleSeg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = () => {
      cycleSeg.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      opts.onCycleSpeed(b.dataset.c as CycleSpeed);
      localStorage.setItem('city-explorer:cycle', b.dataset.c!);
      sfx.click();
    };
  });

  // Jumping the clock is a teaching control, not a preference: a class looks
  // at dusk together and then carries on, so this one is deliberately not
  // remembered between sessions.
  const timeSeg = $('timeSeg');
  timeSeg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = () => {
      timeSeg.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      opts.onSetHour(Number(b.dataset.t));
      sfx.click();
    };
  });

  const soundSeg = $('soundSeg');
  soundSeg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = () => {
      soundSeg.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      const on = b.dataset.s === 'on';
      setMuted(!on);
      localStorage.setItem('city-explorer:sound', on ? 'on' : 'off');
      if (on) sfx.click();
    };
  });
}

/** Restore the graphics / sound / cycle choices from a previous session. */
export function restorePreferences(
  onQuality: (q: Quality) => void,
  onCycleSpeed: (speed: CycleSpeed) => void,
): void {
  const q = (localStorage.getItem('city-explorer:quality') as Quality | null) ?? autoQuality();
  document.querySelectorAll<HTMLButtonElement>('#qualitySeg button').forEach((b) => {
    b.classList.toggle('on', b.dataset.q === q);
  });
  onQuality(q);

  const cycle = (localStorage.getItem('city-explorer:cycle') as CycleSpeed | null) ?? 'normal';
  document.querySelectorAll<HTMLButtonElement>('#cycleSeg button').forEach((b) => {
    b.classList.toggle('on', b.dataset.c === cycle);
  });
  onCycleSpeed(cycle);

  const sound = localStorage.getItem('city-explorer:sound') !== 'off';
  setMuted(!sound);
  document.querySelectorAll<HTMLButtonElement>('#soundSeg button').forEach((b) => {
    b.classList.toggle('on', (b.dataset.s === 'on') === sound);
  });
}

/** A cheap guess so tablets do not start on the heaviest settings. */
function autoQuality(): Quality {
  const cores = navigator.hardwareConcurrency ?? 4;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (mobile && cores <= 4) return 'low';
  if (mobile || cores <= 4) return 'medium';
  return 'high';
}
