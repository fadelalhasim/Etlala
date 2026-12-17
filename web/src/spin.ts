/**
 * Turns a piece round from pictures taken all the way round it. Dragging sideways
 * turns it, a flick keeps it turning for a moment, and a tap zooms in where it lands
 * so lace and beading can be seen up close; dragging then moves the close-up.
 */
export class Spin {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly frames: (HTMLImageElement | null)[];
  private position = 0;
  private speed = 0;
  private zoom = 1;
  private focus = { x: 0.5, y: 0.5 };
  private pointer: { id: number; x: number; y: number; t: number; moved: number } | null = null;
  private frame = 0;
  private alive = true;
  private readonly resize = new ResizeObserver(() => this.fit());
  /** Tells the page how many pictures have arrived, so it can show progress. */
  onProgress: (loaded: number, total: number) => void = () => {};
  onZoom: (zoomed: boolean) => void = () => {};

  constructor(host: HTMLElement, base: string, count: number, label: string) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'spin';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', label);
    this.canvas.tabIndex = 0;
    host.append(this.canvas);
    this.context = this.canvas.getContext('2d')!;
    this.frames = Array.from({ length: count }, () => null);
    this.resize.observe(this.canvas);
    this.load(base, count);
    this.listen();
  }

  /** The first picture comes first so something shows at once, then the rest by distance from it. */
  private async load(base: string, count: number) {
    const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => Math.min(a, count - a) - Math.min(b, count - b));
    let loaded = 0;
    const one = async (i: number) => {
      const image = new Image();
      image.src = `${base}${i}.jpg`;
      await image.decode().catch(() => {});
      if (!this.alive) return;
      if (image.naturalWidth) this.frames[i] = image;
      loaded += 1;
      this.onProgress(loaded, count);
      this.draw();
    };
    await one(order[0]);
    // A few at a time, so a slow connection still fills in the nearest views first.
    const rest = order.slice(1);
    const lanes = Array.from({ length: 4 }, async () => {
      while (rest.length && this.alive) await one(rest.shift()!);
    });
    await Promise.all(lanes);
  }

  private fit() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const { width, height } = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.draw();
  }

  /** The nearest picture that has arrived, so turning never waits for the network. */
  private nearest(index: number) {
    const count = this.frames.length;
    for (let step = 0; step < count; step++) {
      const ahead = this.frames[(index + step) % count];
      if (ahead) return ahead;
      const behind = this.frames[(index - step + count) % count];
      if (behind) return behind;
    }
    return null;
  }

  private draw() {
    const count = this.frames.length;
    const index = ((Math.round(this.position) % count) + count) % count;
    const image = this.nearest(index);
    const { width, height } = this.canvas;
    this.context.clearRect(0, 0, width, height);
    if (!image) return;
    const fit = Math.min(width / image.naturalWidth, height / image.naturalHeight) * this.zoom;
    const w = image.naturalWidth * fit;
    const h = image.naturalHeight * fit;
    // Zoomed in, the point under the finger stays in the middle of the view.
    const x = this.zoom === 1 ? (width - w) / 2 : width / 2 - this.focus.x * w;
    const y = this.zoom === 1 ? (height - h) / 2 : height / 2 - this.focus.y * h;
    this.context.drawImage(image, x, y, w, h);
  }

  private tick = () => {
    this.frame = 0;
    if (!this.pointer && Math.abs(this.speed) > 0.02) {
      this.position += this.speed;
      this.speed *= 0.93;
      this.draw();
      this.frame = requestAnimationFrame(this.tick);
    }
  };

  /** Turns a little by itself when first shown, so visitors see it can be turned. */
  hint() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // A short swing that comes back, so the piece still faces the front afterwards.
    const from = this.position;
    const start = performance.now();
    const swing = (now: number) => {
      if (!this.alive || this.pointer || this.position !== this.swung) return;
      const k = Math.min(1, (now - start) / 1600);
      this.position = this.swung = from + Math.sin(k * Math.PI) * 4;
      this.draw();
      if (k < 1) requestAnimationFrame(swing);
    };
    this.swung = from;
    requestAnimationFrame(swing);
  }

  /** Where the hint last put the piece. Any other position means the visitor took over. */
  private swung = NaN;

  setZoom(on: boolean, at = { x: 0.5, y: 0.5 }) {
    this.zoom = on ? 2.6 : 1;
    this.focus = at;
    this.canvas.dataset.zoomed = String(on);
    this.onZoom(on);
    this.draw();
  }

  get zoomed() {
    return this.zoom > 1;
  }

  /** Where on the picture a point of the screen falls, from 0 to 1 each way. */
  private spot(clientX: number, clientY: number) {
    const image = this.nearest(Math.round(this.position));
    const box = this.canvas.getBoundingClientRect();
    if (!image) return { x: 0.5, y: 0.5 };
    const fit = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
    const w = image.naturalWidth * fit;
    const h = image.naturalHeight * fit;
    const clamp = (value: number) => Math.max(0.1, Math.min(0.9, value));
    return { x: clamp((clientX - box.left - (box.width - w) / 2) / w), y: clamp((clientY - box.top - (box.height - h) / 2) / h) };
  }

  private listen() {
    const canvas = this.canvas;
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, t: performance.now(), moved: 0 };
      this.speed = 0;
      canvas.dataset.grabbing = '';
    });
    canvas.addEventListener('pointermove', (event) => {
      const pointer = this.pointer;
      if (!pointer || pointer.id !== event.pointerId) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      const dt = Math.max(1, performance.now() - pointer.t);
      pointer.moved += Math.abs(dx) + Math.abs(dy);
      if (this.zoomed) {
        const box = canvas.getBoundingClientRect();
        const clamp = (value: number) => Math.max(0.1, Math.min(0.9, value));
        this.focus = { x: clamp(this.focus.x - dx / (box.width * this.zoom)), y: clamp(this.focus.y - dy / (box.height * this.zoom)) };
      } else {
        // One full turn across about the width of the view.
        const step = (dx / canvas.getBoundingClientRect().width) * this.frames.length;
        this.position -= step;
        this.speed = -(step / dt) * 16;
      }
      Object.assign(pointer, { x: event.clientX, y: event.clientY, t: performance.now() });
      this.draw();
    });
    const release = (event: PointerEvent) => {
      const pointer = this.pointer;
      if (!pointer || pointer.id !== event.pointerId) return;
      this.pointer = null;
      delete canvas.dataset.grabbing;
      if (pointer.moved < 8) this.setZoom(!this.zoomed, this.spot(event.clientX, event.clientY));
      else if (!this.zoomed && !this.frame) this.frame = requestAnimationFrame(this.tick);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('keydown', (event) => {
      const turn = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (turn) {
        event.preventDefault();
        this.position += turn;
        this.draw();
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.setZoom(!this.zoomed);
      }
    });
  }

  destroy() {
    this.alive = false;
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.canvas.remove();
  }
}
