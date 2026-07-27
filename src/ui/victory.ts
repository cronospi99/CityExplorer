/** The reward moment: banner + confetti. Short, loud, then out of the way. */

const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

const SUBS = [
  'CORRECT ANSWER!',
  'ENGLISH CHAMPION!',
  'GREAT JOB, LEGEND!',
  'YOU CRUSHED IT!',
  'PERFECT NAVIGATION!',
];

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  s: number;
  r: number;
  vr: number;
  c: string;
  life: number;
}

const COLORS = ['#ffd447', '#ff9d00', '#19d3ff', '#ff4fd8', '#a06bff', '#58c14a', '#ffffff'];

export class Victory {
  private canvas = $<HTMLCanvasElement>('confetti');
  private ctx = this.canvas.getContext('2d')!;
  private pieces: Piece[] = [];
  private timer = 0;

  constructor() {
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  private resize(): void {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  show(sub: string | null, xp: string): void {
    $('vSub').textContent = sub ?? SUBS[Math.floor(Math.random() * SUBS.length)];
    $('vXp').textContent = xp;
    const v = $('victory');
    v.classList.add('on');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => v.classList.remove('on'), 2300);
    this.burst();
  }

  private burst(): void {
    const { width: w, height: h } = this.canvas;
    this.pieces = [];
    for (let i = 0; i < 170; i++) {
      this.pieces.push({
        x: w / 2 + (Math.random() - 0.5) * w * 0.4,
        y: h * 0.28,
        vx: (Math.random() - 0.5) * 11,
        vy: -Math.random() * 9 - 3,
        g: 0.22 + Math.random() * 0.12,
        s: 5 + Math.random() * 7,
        r: Math.random() * 7,
        vr: (Math.random() - 0.5) * 0.3,
        c: COLORS[i % COLORS.length],
        life: 130 + Math.random() * 40,
      });
    }
  }

  update(): void {
    const { ctx } = this;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.pieces.length) return;
    let alive = false;
    for (const p of this.pieces) {
      if (p.life <= 0) continue;
      alive = true;
      p.life--;
      p.vy += p.g;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66);
      ctx.restore();
    }
    if (!alive) this.pieces = [];
  }
}
