/**
 * Input: keyboard, an on-screen thumbstick for phones and tablets, and a
 * gamepad if one is plugged in.
 *
 * The movement axis is expressed in world terms (x = east, z = south) so the
 * camera, the minimap and the citizens' "turn left" all agree.
 */

export interface Axis {
  x: number;
  z: number;
}

export interface InputHandlers {
  /** Drag deltas in pixels while orbiting the camera. */
  onOrbit?(dx: number, dy: number): void;
  onOrbitEnd?(): void;
}

export class Input {
  private keys = new Set<string>();
  private interactQueued = false;
  private stick: HTMLElement | null;
  private knob: HTMLElement | null;
  private touchId: number | null = null;
  private touchStart = { x: 0, y: 0 };
  private touchAxis: Axis = { x: 0, z: 0 };
  private enabled = true;

  private dragId: number | null = null;
  private dragLast = { x: 0, y: 0 };

  constructor(root: HTMLElement, private handlers: InputHandlers = {}) {
    this.stick = root.querySelector('#stick');
    this.knob = root.querySelector('#stickKnob');

    addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(k);
      if (k === 'e' || k === 'enter' || k === ' ') this.interactQueued = true;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());

    const zone = root.querySelector<HTMLElement>('#touchZone');
    if (zone) {
      zone.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
      zone.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });
      zone.addEventListener('touchend', (e) => this.onTouchEnd(e));
      zone.addEventListener('touchcancel', (e) => this.onTouchEnd(e));
    }
    root.querySelector('#actBtn')?.addEventListener('click', () => {
      this.interactQueued = true;
    });

    // Drag anywhere on the 3D view to orbit. The touch thumbstick sits above
    // the canvas in the stacking order, so a thumb on the left of a phone
    // screen still walks instead of spinning the camera.
    const canvas = root.querySelector<HTMLCanvasElement>('#scene');
    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        this.dragId = e.pointerId;
        this.dragLast = { x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.dragId) return;
        this.handlers.onOrbit?.(e.clientX - this.dragLast.x, e.clientY - this.dragLast.y);
        this.dragLast = { x: e.clientX, y: e.clientY };
      });
      const end = (e: PointerEvent) => {
        if (e.pointerId !== this.dragId) return;
        this.dragId = null;
        this.handlers.onOrbitEnd?.();
      };
      canvas.addEventListener('pointerup', end);
      canvas.addEventListener('pointercancel', end);
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.keys.clear();
      this.touchAxis = { x: 0, z: 0 };
      this.touchId = null;
      this.hideStick();
    }
  }

  private showStick(x: number, y: number): void {
    if (!this.stick) return;
    this.stick.style.display = 'block';
    this.stick.style.left = `${x}px`;
    this.stick.style.top = `${y}px`;
    if (this.knob) this.knob.style.transform = 'translate(-50%,-50%)';
  }

  private hideStick(): void {
    if (this.stick) this.stick.style.display = 'none';
  }

  private onTouchStart(e: TouchEvent): void {
    if (this.touchId !== null) return;
    const t = e.changedTouches[0];
    this.touchId = t.identifier;
    this.touchStart = { x: t.clientX, y: t.clientY };
    this.showStick(t.clientX, t.clientY);
    e.preventDefault();
  }

  private onTouchMove(e: TouchEvent): void {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== this.touchId) continue;
      const dx = t.clientX - this.touchStart.x;
      const dy = t.clientY - this.touchStart.y;
      const max = 54;
      const len = Math.hypot(dx, dy);
      const clamped = Math.min(len, max);
      const nx = len ? (dx / len) * clamped : 0;
      const ny = len ? (dy / len) * clamped : 0;
      if (this.knob) this.knob.style.transform = `translate(calc(-50% + ${nx}px), calc(-50% + ${ny}px))`;
      this.touchAxis = { x: nx / max, z: ny / max };
      e.preventDefault();
    }
  }

  private onTouchEnd(e: TouchEvent): void {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== this.touchId) continue;
      this.touchId = null;
      this.touchAxis = { x: 0, z: 0 };
      this.hideStick();
    }
  }

  axis(): Axis {
    if (!this.enabled) return { x: 0, z: 0 };
    let x = 0;
    let z = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) z -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) z += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (x || z) return { x, z };
    if (Math.abs(this.touchAxis.x) + Math.abs(this.touchAxis.z) > 0.12) return this.touchAxis;

    const pad = navigator.getGamepads?.().find((p) => p);
    if (pad) {
      const gx = Math.abs(pad.axes[0]) > 0.2 ? pad.axes[0] : 0;
      const gz = Math.abs(pad.axes[1]) > 0.2 ? pad.axes[1] : 0;
      if (pad.buttons[0]?.pressed) this.interactQueued = true;
      return { x: gx, z: gz };
    }
    return { x: 0, z: 0 };
  }

  get running(): boolean {
    return this.enabled && (this.keys.has('shift') || this.keys.has('shiftleft'));
  }

  /** Edge-triggered "talk / act". */
  consumeInteract(): boolean {
    if (!this.interactQueued) return false;
    this.interactQueued = false;
    return true;
  }
}
