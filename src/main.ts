/**
 * City Explorer — entry point.
 *
 * Wires the 3D world (stage / city / traffic / characters) to the teaching
 * layer (quests / missions / progress) and to the DOM interface, then runs
 * the frame loop. Everything below is orchestration; the rules live in
 * `game/`, the geometry in `world/` and the pixels in `render/`.
 */

import './ui/styles.css';
import { Stage, type Quality } from './render/stage';
import { City, CURB } from './world/city';
import { Traffic } from './world/traffic';
import { Player } from './entities/player';
import { NpcManager } from './entities/npcs';
import { PARK } from './world/layout';
import { BUILDINGS, BUILDING_BY_ID, doorOf, type Building } from './world/buildings';
import { MISSIONS } from './game/missions';
import {
  createState,
  hasSave,
  levelOf,
  loadState,
  saveState,
  statFor,
  XP_PER_CORRECT,
  XP_WITH_HINT,
  type GameState,
} from './game/state';
import { Input } from './core/input';
import { sfx } from './core/audio';
import { Hud } from './ui/hud';
import { Dialog } from './ui/dialog';
import { Victory } from './ui/victory';
import {
  anyModalOpen,
  closeModal,
  fillVocabulary,
  openModal,
  renderMissions,
  renderReport,
  restorePreferences,
  wireModals,
} from './ui/modals';
import type { Npc } from './game/quests';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

async function boot(): Promise<void> {
  const fill = $('loadFill');
  const step = async (pct: number, work: () => void) => {
    fill.style.width = `${pct}%`;
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    work();
  };

  const state: GameState = createState();
  const stage = new Stage($<HTMLCanvasElement>('scene'));

  let city!: City;
  let traffic!: Traffic;
  let npcManager!: NpcManager;
  const player = new Player();

  await step(15, () => {
    city = new City();
    stage.scene.add(city.group);
  });
  await step(45, () => {
    traffic = new Traffic();
    stage.scene.add(traffic.group);
  });
  await step(70, () => {
    npcManager = new NpcManager();
    stage.scene.add(npcManager.group);
    stage.scene.add(player.group);
  });
  await step(90, () => {
    fillVocabulary();
  });

  const hud = new Hud();
  const victory = new Victory();
  const input = new Input(document.body, {
    onOrbit: (dx, dy) => stage.orbit(dx, dy),
    onOrbitEnd: () => stage.endOrbit(),
  });
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) document.body.classList.add('touch');

  /* --------------------------- teaching loop --------------------------- */

  const hintTarget = (): Building | null =>
    state.hintTargetId ? BUILDING_BY_ID.get(state.hintTargetId) ?? null : null;

  function checkMissions(): void {
    for (const m of MISSIONS) {
      if (!state.missionsDone.has(m.id) && m.get(state) >= m.goal) {
        state.missionsDone.add(m.id);
        hud.toast(m.icon, 'MISSION COMPLETE!', m.label);
        sfx.mission();
      }
    }
    if (!state.champion && state.missionsDone.size === MISSIONS.length) {
      state.champion = true;
      setTimeout(() => victory.show('CITY CHAMPION! ALL MISSIONS DONE! 🏆', 'LEGENDARY'), 600);
    }
    hud.update(state);
  }

  function addXp(amount: number): void {
    state.score += amount;
    const lvl = levelOf(state.score);
    if (lvl > state.level) {
      hud.toast('🆙', `LEVEL UP! You are level ${lvl}`, 'Keep helping the citizens, legend!');
    }
    state.level = lvl;
  }

  const dialog = new Dialog({
    onCorrect(npc: Npc, firstTry: boolean) {
      npc.done = true;
      state.helped.add(npc.id);
      state.correct++;
      state.attempts += npc.quest.attempts ?? 1;
      const stat = statFor(state, npc.quest.tag);
      stat.asked++;
      stat.correct++;
      if (firstTry) stat.firstTry++;
      if (npc.quest.hintUsed) stat.hints++;

      const xp = npc.quest.hintUsed ? XP_WITH_HINT : XP_PER_CORRECT;
      addXp(xp);
      if (state.hintTargetId && npc.quest.target?.id === state.hintTargetId) {
        state.hintTargetId = null;
      }
      const view = npcManager.views.find((v) => v.npc.id === npc.id);
      if (view) npcManager.refreshMarker(view);
      sfx.correct();
      victory.show(null, `+${xp} XP${npc.quest.hintUsed ? ' (hint used)' : ''}`);
      checkMissions();
      saveState(state);
    },
    onWrong() {
      sfx.wrong();
    },
    onHint(npc: Npc) {
      if (npc.quest.target) state.hintTargetId = npc.quest.target.id;
    },
    onMinimize() {
      input.setEnabled(true);
    },
    onClose() {
      input.setEnabled(state.running);
    },
  });

  function discover(id: string, emoji: string, title: string, sub: string): void {
    if (state.found.has(id)) return;
    state.found.add(id);
    hud.toast(emoji, title, sub);
    sfx.discover();
    checkMissions();
    saveState(state);
  }

  function checkDiscoveries(): void {
    for (const b of BUILDINGS) {
      if (state.found.has(b.id)) continue;
      const door = doorOf(b);
      if (Math.hypot(door.x - player.position.x, door.y - player.position.z) < 2.3) {
        discover(b.id, b.emoji, `You found ${b.name}!`, `It's ${b.type} on ${b.street}.`);
      }
    }
    if (player.position.x < PARK.w && player.position.z < PARK.h) {
      discover(
        PARK.id,
        PARK.emoji,
        'You found Central Park!',
        "It's a park on the corner of Main Street and 1st Avenue.",
      );
    }
  }

  /* ------------------------------- screens ------------------------------ */

  function startGame(continueSave: boolean): void {
    if (continueSave) {
      loadState(state);
      npcManager.applyProgress(state.helped);
    }
    $('menuScreen').classList.add('hidden');
    hud.setVisible(true);
    state.running = true;
    input.setEnabled(true);
    stage.snapTo(player.position.x, player.position.z);
    hud.update(state);
    checkMissions();
    if (!continueSave) {
      setTimeout(
        () =>
          hud.toast(
            '🎈',
            'Welcome to City Explorer!',
            'Stay on the pavement 🚸 and press E to talk to citizens.',
          ),
        700,
      );
    }
  }

  $('btnPlay').onclick = () => {
    sfx.click();
    startGame(false);
  };
  $('btnContinue').onclick = () => {
    sfx.click();
    startGame(true);
  };
  $('btnHow').onclick = () => openModal('howModal');
  $('btnVocabMenu').onclick = () => openModal('vocabModal');
  $('btnReportMenu').onclick = () => {
    if (hasSave() && !state.running) loadState(state);
    renderReport(state);
    openModal('reportModal');
  };
  $('btnSettings').onclick = () => openModal('settingsModal');
  $('btnVocab').onclick = () => openModal('vocabModal');
  $('btnMissions').onclick = () => {
    renderMissions(state);
    openModal('missionModal');
  };
  $('btnReport').onclick = () => {
    renderReport(state);
    openModal('reportModal');
  };
  $('btnMenu').onclick = () => {
    saveState(state);
    state.running = false;
    input.setEnabled(false);
    dialog.close();
    hud.setVisible(false);
    $('menuScreen').classList.remove('hidden');
    $('btnContinue').classList.toggle('hidden', !hasSave());
  };

  wireModals({
    state,
    onQuality: (q: Quality) => stage.setQuality(q),
    onResetProgress: () => {
      location.reload();
    },
  });
  restorePreferences((q) => stage.setQuality(q));

  $('btnResetView').onclick = () => {
    sfx.click();
    stage.resetView();
  };

  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'r' && !dialog.open && !anyModalOpen()) stage.resetView();
    if (e.key === 'Escape') {
      if (dialog.open) dialog.close();
      else document.querySelectorAll('.modal.on').forEach((m) => closeModal(m.id));
    }
  });
  addEventListener('wheel', (e) => stage.setZoom(stage.zoom + Math.sign(e.deltaY) * 0.08), {
    passive: true,
  });

  $('btnContinue').classList.toggle('hidden', !hasSave());
  fill.style.width = '100%';
  $('loadScreen').classList.add('hidden');
  $('menuScreen').classList.remove('hidden');

  /* ----------------------------- frame loop ----------------------------- */

  let last = performance.now();
  let time = 0;
  let stepTimer = 0;
  let saveTimer = 0;

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;

    const busy = dialog.open || anyModalOpen() || !state.running;
    input.setEnabled(!busy);

    if (!busy) {
      // Movement is screen-relative: rotate it by the camera's yaw so "up"
      // always walks away from the viewer, however far the view has spun.
      const axis = input.axis();
      const world = stage.worldAxis(axis.x, axis.z);
      player.update(dt, world.x, world.z, input.running);
      checkDiscoveries();
      state.playtime += dt;

      // Footsteps, throttled to the walk cycle.
      stepTimer -= dt * (0.5 + player.speed01);
      if (player.speed01 > 0.2 && stepTimer <= 0) {
        sfx.step();
        stepTimer = 0.34;
      }

      const near = npcManager.nearest(player.position.x, player.position.z);
      hud.setTalkHint(dialog.minimized ? null : near);
      if (input.consumeInteract()) {
        if (dialog.minimized && dialog.current) dialog.show(dialog.current);
        else if (near) dialog.show(near);
      }

      saveTimer += dt;
      if (saveTimer > 20) {
        saveTimer = 0;
        saveState(state);
      }
    } else {
      hud.setTalkHint(null);
    }

    if (state.running) traffic.update(dt, time, player.position.x, player.position.z);
    npcManager.update(dt, time, player.position.x, player.position.z);
    city.update(player.position.x, player.position.z, time, hintTarget());
    hud.drawMinimap(state, npcManager.npcs, player.position.x, player.position.z, hintTarget(), stage.yaw);

    stage.update(player.position.x, player.position.z + 1.2, dt);
    stage.syncCutout(player.position.x, player.position.y + 0.9, player.position.z);
    stage.render();
    victory.update();
  }

  // Debug handle: lets the smoke test read draw-call counts and lets anyone
  // poke at the world from the console.
  (window as unknown as Record<string, unknown>).cityExplorer = {
    stage,
    city,
    state,
    stats: () => ({ ...stage.renderer.info.render, memory: { ...stage.renderer.info.memory } }),
  };

  player.reset(9, 4.5);
  player.position.y = CURB;
  stage.snapTo(player.position.x, player.position.z);
  requestAnimationFrame(frame);

  addEventListener('beforeunload', () => saveState(state));
}

boot().catch((err) => {
  console.error(err);
  const load = document.getElementById('loadScreen');
  if (load) {
    load.innerHTML = `<div class="title-wrap"><div class="game-title">OOPS</div>
      <div class="subtitle">The city could not start.<br>${String(err)}</div></div>`;
  }
});
