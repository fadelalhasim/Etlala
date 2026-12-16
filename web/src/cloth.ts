import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';

/**
 * Draws the city dresses as flat cloth, in real centimetres, the way they were
 * made. x runs from the centre line and y runs down from the neck. Stitches are
 * 4 mm crosses. Each design follows the museum piece named in heritage.ts. They
 * are drawings after those pieces, not stitch-for-stitch copies.
 */

const PX = 10; // pixels per centimetre
const CELL = 0.4; // centimetres per stitch
type Paint = string | null;

export class Cloth {
  readonly canvas = document.createElement('canvas');
  readonly g: CanvasRenderingContext2D;

  constructor(readonly width: number, readonly height: number, base: string) {
    this.canvas.width = Math.round(width * PX);
    this.canvas.height = Math.round(height * PX);
    this.g = this.canvas.getContext('2d')!;
    this.g.fillStyle = base;
    this.g.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Queues every drawing call instead of running it. */
  defer(jobs: (() => void)[]) {
    const own = this as unknown as Record<string, unknown>;
    for (const name of ['patch', 'shape', 'line', 'weave', 'stitch', 'cord', 'coil', 'neck', 'run'] as const) {
      const method = (Cloth.prototype[name] as (...args: unknown[]) => void).bind(this);
      own[name] = (...args: unknown[]) => jobs.push(() => method(...args));
    }
  }

  /** For drawing straight on the canvas in the right order. */
  run(work: (g: CanvasRenderingContext2D) => void) {
    work(this.g);
  }

  private px(x: number) {
    return (x + this.width / 2) * PX;
  }

  /** A plain strip of cloth, given by its left edge. */
  patch(x: number, y: number, w: number, h: number, color: string) {
    this.g.fillStyle = color;
    this.g.fillRect(this.px(x), y * PX, w * PX, h * PX);
  }

  /** The same strip on both sides of the centre line. */
  pair(x: number, y: number, w: number, h: number, color: string) {
    this.patch(x, y, w, h, color);
    this.patch(-x - w, y, w, h, color);
  }

  shape(points: [number, number][], color: string) {
    for (const side of [1, -1]) {
      this.g.fillStyle = color;
      this.g.beginPath();
      points.forEach(([x, y], i) => (i ? this.g.lineTo(this.px(x * side), y * PX) : this.g.moveTo(this.px(x * side), y * PX)));
      this.g.fill();
    }
  }

  line(points: [number, number][], color: string, width = 0.3, mirror = true) {
    for (const side of mirror ? [1, -1] : [1]) {
      this.g.strokeStyle = color;
      this.g.lineWidth = width * PX;
      this.g.lineJoin = 'round';
      this.g.beginPath();
      points.forEach(([x, y], i) => (i ? this.g.lineTo(this.px(x * side), y * PX) : this.g.moveTo(this.px(x * side), y * PX)));
      this.g.stroke();
    }
  }

  /** Threads of the weave, so plain cloth does not look like plastic. */
  weave(strength = 0.06) {
    const { g, canvas } = this;
    for (let x = 0; x < canvas.width; x += 2) {
      g.fillStyle = `rgba(${x % 4 ? '255,255,255' : '0,0,0'},${strength * (0.4 + 0.6 * Math.abs(Math.sin(x * 12.9898)))})`;
      g.fillRect(x, 0, 1, canvas.height);
    }
    for (let y = 0; y < canvas.height; y += 2) {
      g.fillStyle = `rgba(${y % 4 ? '0,0,0' : '255,255,255'},${strength * (0.4 + 0.6 * Math.abs(Math.sin(y * 78.233)))})`;
      g.fillRect(0, y, canvas.width, 1);
    }
  }

  private cross(px: number, py: number) {
    const { g } = this;
    const s = CELL * PX;
    g.moveTo(px + 0.5, py + 0.5);
    g.lineTo(px + s - 0.5, py + s - 0.5);
    g.moveTo(px + s - 0.5, py + 0.5);
    g.lineTo(px + 0.5, py + s - 0.5);
  }

  /**
   * Cross-stitches a region. `paint` gets the stitch column and row, counted from
   * the region's own middle column and top row.
   */
  stitch(cx: number, y: number, w: number, h: number, paint: (i: number, j: number) => Paint) {
    const half = Math.round(w / CELL / 2);
    const rows = Math.round(h / CELL);
    const strokes = new Map<string, [number, number][]>();
    for (let j = 0; j < rows; j++) {
      for (let i = -half; i <= half; i++) {
        const color = paint(i, j);
        if (!color) continue;
        if (!strokes.has(color)) strokes.set(color, []);
        strokes.get(color)!.push([Math.round(this.px(cx + (i - 0.5) * CELL)), Math.round((y + j * CELL) * PX)]);
      }
    }
    this.g.lineWidth = 1.9;
    this.g.lineCap = 'round';
    for (const [color, list] of strokes) {
      this.g.strokeStyle = color;
      this.g.beginPath();
      for (const [a, b] of list) this.cross(a, b);
      this.g.stroke();
    }
  }

  /** Stitches a region and its mirror image. */
  stitchPair(cx: number, y: number, w: number, h: number, paint: (i: number, j: number) => Paint) {
    this.stitch(cx, y, w, h, paint);
    this.stitch(-cx, y, w, h, (i, j) => paint(-i, j));
  }

  motif(rows: string[], cx: number, y: number, colors: Record<string, string>) {
    const half = rows[0].length;
    this.stitch(cx, y, (half * 2 - 1) * CELL, rows.length * CELL, (i, j) => colors[rows[j]?.[half - 1 - Math.abs(i)] ?? '0'] ?? null);
  }

  motifPair(rows: string[], cx: number, y: number, colors: Record<string, string>) {
    this.motif(rows, cx, y, colors);
    this.motif(rows, -cx, y, colors);
  }

  /** Couched cord laid in a ring, the tahriri work of Bethlehem. */
  cord(cx: number, cy: number, radius: number, color: string, width = 0.22) {
    const { g } = this;
    g.strokeStyle = color;
    g.lineWidth = width * PX;
    g.beginPath();
    g.arc(this.px(cx), cy * PX, radius * PX, 0, Math.PI * 2);
    g.stroke();
  }

  coil(cx: number, cy: number, radius: number, color: string, turns = 2.5, width = 0.16) {
    const { g } = this;
    g.strokeStyle = color;
    g.lineWidth = width * PX;
    g.beginPath();
    for (let a = 0; a <= turns * Math.PI * 2; a += 0.25) {
      const r = (radius * a) / (turns * Math.PI * 2);
      g.lineTo(this.px(cx + Math.cos(a) * r), (cy + Math.sin(a) * r) * PX);
    }
    g.stroke();
  }

  /** Cuts the neck opening right through the cloth, then binds its edge. */
  neck(shape: (g: CanvasRenderingContext2D, at: (x: number, y: number) => [number, number]) => void, binding: string, width = 0.45) {
    const { g } = this;
    const at = (x: number, y: number): [number, number] => [this.px(x), y * PX];
    g.beginPath();
    shape(g, at);
    g.save();
    g.fillStyle = '#000';
    g.globalCompositeOperation = 'destination-out';
    g.fill();
    g.restore();
    g.strokeStyle = binding;
    g.lineWidth = width * PX;
    g.lineJoin = 'round';
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.lineWidth *= 2;
    g.stroke();
    g.restore();
  }

  texture() {
    const texture = new CanvasTexture(this.canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = 4;
    // The drawing lives on the graphics card from now on.
    texture.onUpdate = () => {
      this.canvas.width = this.canvas.height = 1;
      texture.onUpdate = null;
    };
    return texture;
  }
}

// Motifs: the left half of each, in stitches. The right half mirrors it. --------
const STAR = ['0000010', '0000112', '1001121', '1112211', '0122221', '0012223', '1122334'];
const starRows = [...STAR, ...STAR.slice(0, -1).reverse()];
const CYPRESS = ['00001', '00012', '00122', '01223', '01232', '12323', '01232', '12323', '01232', '12332', '01223', '00122', '00011', '00001', '00111'];
/** The hanging cypress drops of the southern coast, as on the Isdud necklace. */
const DROP = ['01110', '00101', '00010', '00001', '00012', '00123', '01233', '12333', '01233', '00123', '00012', '00001', '00010', '00101', '01110'];
const ROSE = ['00110', '01221', '12212', '12123', '01233', '12123', '12212', '01221', '00110'];
const BIRD = ['0000110000', '0001211000', '0000111000', '1000011110', '1100111221', '0111122210', '0011111100', '0000101000', '0001101100'];

const diamond = (i: number, j: number, size: number) => Math.abs(i) + Math.abs(j) <= size;
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Small leaves climbing both sides of a stem: the feather, irq al-reesh. */
const feather = (i: number, j: number, stem: string, leaf: string, tip: string): Paint => {
  const a = Math.abs(i);
  if (a === 0) return stem;
  const k = mod(j + a, 5);
  return a <= 4 && k < 2 ? (a === 4 ? tip : leaf) : null;
};
/** Triangles in a row: mountains. */
const mountains = (i: number, j: number, height: number, color: string, peak: string): Paint => {
  const k = Math.abs(mod(i, height * 2) - height);
  return j >= k ? (j === k ? peak : color) : null;
};
/** The large crossed shape in the side gores of Majdal and Isdud. */
const crossed = (i: number, j: number, half: number, height: number, colors: string[]): Paint => {
  const v = (j / height) * 2 - 1;
  const u = i / half;
  const near = Math.abs(Math.abs(u) - Math.abs(v));
  if (near < 0.10) return colors[0];
  if (near < 0.17) return colors[3];
  if (Math.abs(v) < 0.16 && Math.abs(u) > 0.1) return mod(i, 3) ? colors[1] : colors[3];
  if (Math.abs(u) < Math.abs(v) - 0.2) return mod(i, 4) === 0 ? colors[mod(Math.round(i / 4), 3)] : mod(i, 4) === 2 && mod(j, 5) < 2 ? colors[4] : null;
  if (Math.abs(v) < Math.abs(u) - 0.22) return mod(j, 4) === 0 ? colors[2] : mod(i + j, 6) === 0 ? colors[4] : null;
  return null;
};

type Draw = (front: Cloth, back: Cloth, sleeve: Cloth) => void;
/** Lets a frame through, so drawing thousands of stitches never freezes the room. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 24));
export const SIZE = 150;
export const SLEEVE = { width: 36, height: 56 };

const roundNeck = (slit: number) => (g: CanvasRenderingContext2D, at: (x: number, y: number) => [number, number]) => {
  g.moveTo(...at(-12, -1));
  g.lineTo(...at(-7.5, 0));
  g.quadraticCurveTo(...at(-6.5, 5.2), ...at(-0.9, 5.8));
  g.lineTo(...at(0, 5.8 + slit));
  g.lineTo(...at(0.9, 5.8));
  g.quadraticCurveTo(...at(6.5, 5.2), ...at(7.5, 0));
  g.lineTo(...at(12, -1));
  g.closePath();
};
const vNeck = (depth: number) => (g: CanvasRenderingContext2D, at: (x: number, y: number) => [number, number]) => {
  g.moveTo(...at(-9, -1));
  g.quadraticCurveTo(...at(-4.6, depth * 0.45), ...at(0, depth));
  g.quadraticCurveTo(...at(4.6, depth * 0.45), ...at(9, -1));
  g.closePath();
};
const squareNeck = (g: CanvasRenderingContext2D, at: (x: number, y: number) => [number, number]) => {
  g.moveTo(...at(-9, -1));
  g.lineTo(...at(-6.6, 8));
  g.quadraticCurveTo(...at(-6.2, 10.4), ...at(-4.2, 10.4));
  g.lineTo(...at(4.2, 10.4));
  g.quadraticCurveTo(...at(6.2, 10.4), ...at(6.6, 8));
  g.lineTo(...at(9, -1));
  g.closePath();
};
const backNeck = (g: CanvasRenderingContext2D, at: (x: number, y: number) => [number, number]) => {
  g.moveTo(...at(-12, -1));
  g.lineTo(...at(-7, 0));
  g.quadraticCurveTo(...at(0, 2.6), ...at(7, 0));
  g.lineTo(...at(12, -1));
  g.closePath();
};

const gaza: Draw = (front, back, sleeve) => {
  const fuchsia = '#A5187C';
  const rose = '#C9557C';
  const tan = '#C48F62';
  const blue = '#5F82B4';
  const brown = '#8E3D48';
  for (const cloth of [front, back]) {
    cloth.pair(15, 0, 4, SIZE, fuchsia);
    cloth.shape([[30, 22], [33, 22], [41.5, SIZE], [38, SIZE]], fuchsia);
    cloth.weave();
    // Two parallel bands with cypress, on a Majdalawi ground.
    cloth.stitchPair(25.5, 42, 3.6, 92, (i, j) => {
      const row = CYPRESS[mod(j, 19)];
      const key = row?.[4 - Math.min(4, Math.abs(i))];
      return mod(j, 19) > 15 ? (diamond(i, mod(j, 19) - 17, 1) ? tan : null) : key && key !== '0' && Math.abs(i) < 5 ? (key === '3' ? tan : brown) : null;
    });
  }
  front.stitch(0, 2, 25.5, 30, (i, j) => {
    const a = Math.abs(i);
    if (a >= 31 || j >= 74) return blue;
    if (a === 30 || j === 73) return tan;
    if (a > 20 || j > 62) return mod(a + j, 9) < 5 && mod(a - j, 9) < 6 ? rose : mod(j + a * 2, 7) < 2 ? tan : null;
    if (a === 20 || j === 62 || j === 24) return tan;
    const y = j - 43;
    if (diamond(i, y, 5) || (a > 2 && Math.abs(a - Math.abs(y)) < 2 && a < 12)) return mod(a + j, 5) === 0 ? tan : rose;
    if (a > 12) return mod(a, 4) === 0 ? tan : mod(j, 6) < 3 ? rose : null;
    return mod(i * 3 + j * 5, 11) < 3 ? tan : null;
  });
  front.neck(squareNeck, blue, 0.35);
  back.stitch(0, 4, 24, 4, (i, j) => feather(j - 5, i, tan, rose, blue));
  back.neck(backNeck, blue, 0.35);
  sleeve.patch(-3, 0, 6, SLEEVE.height, fuchsia);
  sleeve.weave();
};

const SOUTH = { fuchsia: '#B3215F', pink: '#D2508F', red: '#9C1D30', cream: '#E6D6AB', green: '#5E8C6A', orange: '#D9803A', violet: '#6B3A86' };

const southernGores = (cloth: Cloth, spread: number) => {
  const { fuchsia, pink, red, cream, green } = SOUTH;
  const colors = [fuchsia, red, pink, cream, green];
  cloth.stitchPair(17 + spread, 56, 17, 30, (i, j) => crossed(i, j, 21, 75, colors));
  cloth.stitchPair(17 + spread, 88, 17, 7, (i, j) => (mod(j, 6) === 0 ? cream : mod(i, 4) === 0 ? pink : mod(j, 6) < 3 ? fuchsia : red));
  cloth.stitchPair(17 + spread, 97, 17, 30, (i, j) => crossed(i, j, 21, 75, colors));
  // Lighter scattered stitches carry the work out to the side seam.
  cloth.stitchPair(31 + spread, 60, 9, 68, (i, j) => (Math.abs(i) % 5 === 0 ? (mod(j, 8) < 5 ? (i === 0 ? pink : fuchsia) : mod(j, 8) === 6 ? cream : null) : mod(j, 16) === 2 && Math.abs(i) % 5 !== 2 ? red : null));
  for (const [x, top] of [[10, 46], [14, 42], [18, 40], [23, 44]]) {
    cloth.motifPair(DROP, x + spread, top, { 1: cream, 2: pink, 3: fuchsia });
    cloth.motifPair(DROP, x + spread, 128 - (top - 40) * 0.4, { 1: green, 2: red, 3: pink });
  }
};
const southernHem = (back: Cloth) => {
  const { fuchsia, pink, red, cream, orange } = SOUTH;
  // Cypress and mountains fill the lower back.
  for (let k = 0; k < 3; k++) {
    back.stitch(0, 92 + k * 15, 46, 4.4, (i, j) => mountains(i, j, 10, k % 2 ? red : fuchsia, cream));
    for (let x = -21; x <= 21; x += 6) back.motif(CYPRESS, x, 98 + k * 15, { 1: pink, 2: k % 2 ? orange : fuchsia, 3: cream });
  }
};
const southernSleeve = (sleeve: Cloth) => {
  const { fuchsia, pink, cream, green, violet } = SOUTH;
  sleeve.stitch(0, 4, 7, 44, (i, j) => {
    const k = mod(j, 12);
    if (Math.abs(i) === 8) return fuchsia;
    return k < 2 ? pink : diamond(mod(i + 4, 8) - 4, k - 6, 2) ? (mod(Math.floor(j / 12), 3) === 0 ? green : mod(Math.floor(j / 12), 3) === 1 ? cream : violet) : mod(i + j, 7) === 0 ? fuchsia : null;
  });
  sleeve.stitch(0, 50.5, 34, 4.4, (i, j) => mountains(i, j, 9, fuchsia, cream));
};

const majdal: Draw = (front, back, sleeve) => {
  const { fuchsia, pink, red, cream } = SOUTH;
  for (const cloth of [front, back, sleeve]) cloth.weave(0.05);
  front.line([[15.5, 8], [16.5, 134]], '#A8483F', 0.14);
  // A block of columns that closes into a point: the qiladeh.
  front.stitch(0, 4, 27, 36, (i, j) => {
    const a = Math.abs(i);
    if (j < 34) {
      if (a > 32) return null;
      if (a > 29) return mod(j, 2) ? fuchsia : null;
      const k = mod(a, 8);
      if (k === 0) return pink;
      const d = Math.abs(k - 4) + Math.abs(mod(j, 8) - 4);
      return d === 3 ? cream : d < 2 ? red : mod(a + j, 2) ? fuchsia : red;
    }
    if (a > 30 - (j - 34) * 0.62) return null;
    const c = mod(j - 34 + a, 9);
    return c < 2 ? cream : c < 4 ? fuchsia : c < 5 ? pink : c < 7 ? red : pink;
  });
  for (let k = 0; k <= 5; k++) front.motifPair(DROP, 12.2 - k * 2.4, 17.5 + k * 4.1, { 1: cream, 2: pink, 3: k % 2 ? red : fuchsia });
  front.neck(vNeck(17), '#B98A4E', 0.3);
  southernGores(front, 13);
  southernGores(back, 13);
  southernHem(back);
  back.neck(backNeck, '#B98A4E', 0.3);
  southernSleeve(sleeve);
};

const isdud: Draw = (front, back, sleeve) => {
  const { fuchsia, pink, red, cream, green, orange, violet } = SOUTH;
  for (const cloth of [front, back, sleeve]) cloth.weave(0.07);
  front.line([[14.5, 8], [15.5, 134]], '#A8483F', 0.14);
  // Squares stepping down to a point, ringed by hanging cypress.
  const S = 10;
  front.stitch(0, 8, 29, 24, (i, j) => {
    const a = Math.abs(i);
    const step = Math.max(0, Math.floor((a + S / 2) / S));
    const top = 26 - step * 8;
    if (step > 3 || j < top || j >= top + S * (step === 0 ? 2 : 1.7)) return null;
    const x = mod(a + S / 2, S);
    const y = mod(j - top, S);
    if (x === 0 || y === 0) return cream;
    if (x === y || x === S - y) return pink;
    return diamond(x - 5, y - 5, 1) ? cream : y < 5 ? red : fuchsia;
  });
  [[0, 27.5], [3.6, 26], [7, 22.5], [10.2, 19], [13, 15]].forEach(([x, y], k) => {
    const colors = { 1: k % 2 ? green : cream, 2: [pink, orange, violet, pink, red][k], 3: fuchsia };
    if (x) front.motifPair(DROP, x, y, colors);
    else front.motif(DROP, x, y, colors);
  });
  [[7.4, 2.5], [10.4, 1.5], [13.2, 2]].forEach(([x, y], k) => front.motifPair(DROP, x, y, { 1: cream, 2: k % 2 ? orange : pink, 3: fuchsia }));
  front.neck(vNeck(17), '#C39A55', 0.35);
  southernGores(front, 11.5);
  southernGores(back, 11.5);
  for (const cloth of [front, back]) cloth.stitchPair(41, 52, 1.6, 78, (i, j) => (mod(j, 5) === 2 && Math.abs(i) < 2 ? [green, orange, pink, violet][mod(Math.floor(j / 5), 4)] : mod(j, 5) === 1 && i === 0 ? cream : null));
  southernHem(back);
  back.neck(backNeck, '#C39A55', 0.3);
  southernSleeve(sleeve);
};

const dajan: Draw = (front, back, sleeve) => {
  const red = '#8E1830';
  const bright = '#B92A3C';
  const blue = '#3B3A78';
  const green = '#2F6B48';
  for (const cloth of [front, back, sleeve]) cloth.weave(0.05);
  const blocks = (i: number, j: number, half: number): Paint => {
    const a = Math.abs(i);
    if (a > half) return null;
    if (a === half) return mod(j, 2) ? red : green;
    if (a > half - 3) return mod(j + a, 4) < 2 ? bright : null;
    const k = mod(j, 12);
    if (k === 0) return red;
    const own = [red, blue, bright, blue][mod(Math.floor(j / 12), 4)];
    return diamond(i, k - 6, 2) ? '#E7D9B4' : a < half - 4 ? own : null;
  };
  // Dense chest panel edged with a row of small feathers.
  front.stitch(0, 9, 24, 31, (i, j) => {
    const a = Math.abs(i);
    if (j > 70) return mod(j, 3) ? (mod(i, 4) === 0 ? null : red) : bright;
    if (a > 25) return a > 29 ? null : mod(j, 5) === 0 ? red : mod(j, 5) < 3 && a < 28 ? bright : null;
    if (j < 36) {
      const k = mod(a, 9);
      if (k === 0) return blue;
      return diamond(k - 4.5, mod(j, 12) - 6, 3) ? (mod(Math.floor(j / 12), 2) ? green : '#D7879A') : mod(j, 2) ? red : bright;
    }
    const c = mod(j - 36 + a, 8);
    return a === 0 ? '#D7C89A' : c < 2 ? blue : c < 4 ? green : c < 6 ? bright : red;
  });
  front.motifPair(ROSE, 9.5, 3.2, { 1: green, 2: red, 3: bright });
  front.neck(roundNeck(15), red, 0.28);
  for (const cloth of [front, back]) {
    cloth.stitchPair(30, 56, 9, 78, (i, j) => blocks(i, j, 11));
    cloth.stitchPair(30, 51.5, 9, 4.4, (i, j) => mountains(i, j, 6, red, green));
    for (const x of [27, 30, 33]) cloth.motifPair(CYPRESS, x, 45.5, { 1: red, 2: green, 3: blue });
    // A climbing line of blossoms beside the gore.
    for (let y = 52; y < 128; y += 5) cloth.motifPair(['0110', '1221', '1232', '1221', '0110'], y % 2 ? 22.2 : 23.4, y, { 1: y % 3 ? blue : green, 2: bright, 3: '#E0B04A' });
  }
  // Heavier lower back: mountains under cypress, stars and feathers.
  back.stitch(0, 112, 42, 4.8, (i, j) => mountains(i, j, 12, red, blue));
  for (let x = -18; x <= 18; x += 6) back.motif(CYPRESS, x, 104.5, { 1: red, 2: bright, 3: green });
  for (let x = -18; x <= 18; x += 7.2) back.motif(starRows, x, 119, { 1: red, 2: bright, 3: blue, 4: '#E7D9B4' });
  back.stitch(0, 126, 42, 3.6, (i, j) => feather(j - 4, i, red, bright, blue));
  back.neck(backNeck, red, 0.28);
  sleeve.stitch(0, 3, 8, 46, (i, j) => blocks(i, j, 10));
  sleeve.stitch(0, 50, 34, 4, (i, j) => feather(j - 5, i, red, bright, green));
};

const ramla: Draw = (front, back, sleeve) => {
  const red = '#86172F';
  const plum = '#5A1B45';
  const yellow = '#E0A93A';
  const green = '#3F7A4E';
  const ink = '#24223A';
  for (const cloth of [front, back, sleeve]) cloth.weave(0.06);
  // Yoke of striped Ottoman silk, edged with green and orange heremzi.
  for (const cloth of [front, back]) {
    cloth.patch(-17, 0, 34, 6.4, '#D8745C');
    for (let x = -16; x < 17; x += 3.1) cloth.patch(x, 0, 0.8, 6.4, '#E3CFA2');
    cloth.patch(-17, 6.4, 34, 1.2, green);
    cloth.patch(-17, 7.6, 34, 1.6, '#DE8138');
    for (let x = -17; x < 17; x += 1.6) cloth.shape([[Math.abs(x), 7.5], [Math.abs(x) + 1.5, 7.5], [Math.abs(x) + 0.75, 8.5]], green);
  }
  front.stitch(0, 10.5, 22, 24, (i, j) => {
    const a = Math.abs(i);
    const edge = Math.max(a, j - 32);
    if (edge > 23) return mod(a > 23 ? j : i, 4) < 2 ? red : plum;
    if (edge > 21) return mod(a > j - 32 ? j : i, 4) === 1 ? red : null;
    if (edge > 19) return plum;
    if (edge > 13) return mod(a + j, 5) < 2 || mod(a - j, 9) < 2 ? red : null;
    if (edge === 13) return yellow;
    if (edge > 4) {
      const x = edge - 8.5;
      const y = mod(a > j - 32 ? j : i, 10) - 5;
      if (Math.abs(x) > 3.6 || Math.abs(y) === 5) return red;
      return diamond(x, y, 1) ? yellow : Math.abs(Math.abs(x) - Math.abs(y)) < 1 ? null : plum;
    }
    return red;
  });
  front.neck(roundNeck(18), plum, 0.35);
  const gore = (cloth: Cloth) => {
    cloth.stitchPair(33, 55, 24, 3.6, (i, j) => mountains(i, j, 5, red, yellow));
    // Vines of small roses between bands, with fans along the side seam.
    cloth.stitchPair(24.5, 59, 5, 76, (i, j) => {
      const k = mod(j, 11) - 5;
      return Math.abs(i) === 6 ? red : diamond(i, k, 4) && !diamond(i, k, 1) && (i + k) % 2 === 0 ? (mod(Math.floor(j / 11), 3) ? red : plum) : null;
    });
    cloth.stitchPair(30.5, 59, 6, 76, (i, j) => {
      const stem = Math.round(Math.sin(j * 0.22) * 3);
      if (i === stem) return green;
      const k = mod(j, 9) - 4;
      const side = Math.floor(j / 9) % 2 ? 4 : -4;
      return diamond(i - side, k, 2) ? (diamond(i - side, k, 0) ? yellow : red) : Math.abs(i) === 7 ? plum : null;
    });
    cloth.stitchPair(38, 59, 8, 76, (i, j) => {
      const k = mod(j, 20) - 10;
      const a = Math.abs(i);
      if (a === 10) return red;
      if (Math.abs(k) === 10) return red;
      const tone = [yellow, red, ink, yellow, green][mod(Math.floor(j / 20), 5)];
      return a > Math.abs(k) ? (i > 0 === k > 0 ? tone : red) : (i > 0 === k > 0 ? red : null);
    });
  };
  gore(front);
  gore(back);
  front.stitchPair(19.8, 64, 1.6, 70, (i, j) => (mod(j + (i > 0 ? 2 : 0), 4) < 2 ? red : null));
  // The back: the pasha's tent, ears of wheat, tall palm and mountains.
  back.stitch(0, 84, 36, 8, (i, j) => {
    const a = Math.abs(mod(i, 22) - 11);
    return a + j < 4 ? null : a === 11 || j === 19 ? red : Math.abs(a - j * 0.5) < 1.2 ? plum : mod(a + j, 4) < 2 ? red : null;
  });
  for (let x = -16; x <= 16; x += 8) back.stitch(x, 94, 6.4, 22, (i, j) => {
    const a = Math.abs(i);
    if (a === 0) return plum;
    return a < 8 && mod(j + a, 7) < 3 && j > a ? red : null;
  });
  back.stitch(0, 118, 40, 4, (i, j) => feather(j - 4, i, plum, red, yellow));
  back.stitch(0, 124, 40, 4.4, (i, j) => mountains(i, j, 10, red, plum));
  back.neck(backNeck, green, 0.35);
  for (const y of [14, 22, 30, 38]) sleeve.motif(ROSE, 0, y, { 1: plum, 2: red, 3: yellow });
  sleeve.stitch(0, 47, 34, 8, (i, j) => (j < 2 || j > 17 ? red : mod(i + j, 8) < 3 ? red : mod(i - j, 8) < 3 ? plum : null));
};

/** The watch, sa'a: rings of couched cord with a lit centre. */
const watch = (cloth: Cloth, x: number, y: number, r: number, colors: string[]) => {
  cloth.cord(x, y, r, colors[0], 0.3);
  cloth.cord(x, y, r * 0.78, colors[1], 0.18);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    cloth.cord(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.11, colors[2], 0.14);
  }
  cloth.cord(x, y, r * 0.28, colors[0], 0.26);
  cloth.cord(x, y, r * 0.08, colors[1], 0.26);
};
/** Small triangles of applied taffeta around a panel: manajil, the sickles. */
const sickles = (cloth: Cloth, x: number, y: number, w: number, h: number, color: string, step = 1) => {
  const at = (a: number, b: number): [number, number] => [(a + cloth.width / 2) * PX, b * PX];
  cloth.run((g) => {
  g.fillStyle = color;
  const tooth = (a: number, b: number, dx: number, dy: number) => {
    g.beginPath();
    g.moveTo(...at(a, b));
    g.lineTo(...at(a + dx * step, b + dy * step));
    g.lineTo(...at(a + (dx * step) / 2 + dy * step * 0.7, b + (dy * step) / 2 - dx * step * 0.7));
    g.fill();
  };
  for (let k = 0; k < w; k += step) {
    tooth(x + k, y, 1, 0);
    tooth(x + k + step, y + h, -1, 0);
  }
  for (let k = 0; k < h; k += step) {
    tooth(x, y + k + step, 0, -1);
    tooth(x + w, y + k, 0, 1);
  }
  });
};
const dots = (cloth: Cloth, x: number, y: number, w: number, h: number, colors: string[], gap = 1.1) => {
  for (let b = 0; b < h; b += gap) {
    for (let a = 0; a < w; a += gap) {
      const k = Math.round(a / gap) * 7 + Math.round(b / gap) * 3;
      cloth.cord(x + a + (Math.round(b / gap) % 2 ? gap / 2 : 0), y + b, 0.2, colors[mod(k, colors.length)], 0.16);
    }
  }
};

const quds: Draw = (front, back, sleeve) => {
  const red = '#A8182C';
  const gold = '#E0B23F';
  const violet = '#6A3594';
  const orange = '#E06A25';
  const olive = '#7E7B2C';
  // Ghabani: cream-gold cloth with a fine diagonal pattern in gold silk.
  for (const cloth of [front, back, sleeve]) {
    cloth.run((g) => {
    const { canvas } = g;
    g.lineWidth = 2;
    for (let k = -canvas.height; k < canvas.width; k += 26) {
      g.strokeStyle = 'rgba(255,240,196,.75)';
      g.beginPath();
      for (let y = 0; y <= canvas.height; y += 6) g.lineTo(k + y * 0.9 + Math.sin(y * 0.24) * 4, y);
      g.stroke();
    }
    for (let y = 0; y < canvas.height; y += 26) for (let x = (y / 26) % 2 ? 13 : 0; x < canvas.width; x += 26) {
      g.fillStyle = 'rgba(170,112,28,.35)';
      g.fillRect(x, y, 4, 4);
    }
    });
    cloth.weave(0.04);
  }
  const gores = (cloth: Cloth) => {
    cloth.shape([[25, 48], [80, 48], [80, SIZE], [33, SIZE]], red);
    for (const side of [1, -1]) {
      for (const [x, y] of [[34, 84], [38, 118]]) watch(cloth, x * side, y, 4, [gold, violet, orange]);
      for (const y of [66, 100, 130]) dots(cloth, side > 0 ? 32 : -41, y, 9, 6, [gold, violet, olive, orange]);
    }
    // Two lines of sickles down the body.
    for (let y = 40; y < 134; y += 1.1) {
      cloth.shape([[19.4, y], [20.6, y + 0.55], [19.4, y + 1.1]], red);
    }
  };
  gores(front);
  gores(back);
  front.patch(-20, 0, 40, 10, red);
  front.patch(-14, 10, 28, 3.4, '#3A1D3E');
  front.motifPair(BIRD, 7, 10.1, { 1: gold, 2: orange });
  front.patch(-14, 13.4, 28, 27, red);
  sickles(front, -14, 13.4, 28, 27, orange);
  dots(front, -12.4, 15, 25, 24, [gold, violet, olive, '#D94A5C'], 1.05);
  front.patch(-8.6, 18.5, 17.2, 17.2, red);
  front.line([[8.6, 18.5], [8.6, 35.7], [0, 35.7]], olive, 0.5);
  front.line([[7.8, 19.3], [7.8, 34.9], [0, 34.9]], violet, 0.24);
  for (const x of [-4.1, 4.1]) for (const y of [23.2, 31]) watch(front, x, y, 3, [gold, violet, orange]);
  front.coil(0, 27.1, 1.4, orange);
  front.neck(roundNeck(14), gold, 0.4);
  back.stitch(0, 100, 30, 1.2, () => null);
  watch(back, 0, 114, 6, [red, gold, violet]);
  back.line([[12, 100], [12, 128], [0, 128]], red, 0.5);
  back.line([[12, 100], [0, 100]], red, 0.5);
  back.neck(backNeck, gold, 0.4);
  sleeve.patch(-5, 0, 10, SLEEVE.height, red);
  sleeve.patch(-5, 22, 10, 12, orange);
  watch(sleeve, 0, 42, 3.8, [gold, violet, orange]);
  dots(sleeve, -4, 49, 8.6, 6, [gold, violet, olive]);
};

const ramallah: Draw = (front, back, sleeve) => {
  const wine = '#7A1B2D';
  const deep = '#4F1220';
  const rose = '#A8424C';
  for (const cloth of [front, back, sleeve]) cloth.weave(0.07);
  const band = (i: number, j: number, half: number): Paint => {
    const a = Math.abs(i);
    if (a === half) return mod(j, 4) < 3 ? wine : null;
    if (a > half) return null;
    const k = mod(j, 16);
    const row = starRows[k];
    const key = row?.[6 - Math.min(6, a)];
    return a < 7 && key && key !== '0' ? (key === '4' ? null : key === '3' ? deep : wine) : a < half - 1 && k > 13 ? rose : null;
  };
  // The arch, qos, fills the chest panel.
  front.stitch(0, 5, 27, 33, (i, j) => {
    const a = Math.abs(i);
    if (a > 31 || j > 80) return mod(a + j, 4) < 2 ? wine : null;
    const arch = Math.hypot(a / 27, (j - 14) / 62);
    if (arch > 0.82 && arch < 1 && j > 10) return mod(Math.round(arch * 60) + a, 3) ? wine : deep;
    if (arch >= 1) return mod(a * 2 + j, 9) < 4 && mod(a - j, 7) < 4 ? rose : null;
    const k = mod(a + 2, 9);
    if (k === 0) return wine;
    return diamond(k - 4.5, mod(j, 10) - 5, 3) ? (mod(Math.floor(j / 10), 2) ? wine : deep) : mod(i + j, 4) === 0 ? rose : null;
  });
  front.neck(roundNeck(15), wine, 0.3);
  front.stitchPair(16.5, 42, 7.4, 92, (i, j) => band(i, j, 9));
  front.stitchPair(26, 46, 5, 88, (i, j) => feather(i, j, wine, wine, rose));
  // Tall palms across the lower back: the mark of a Ramallah dress.
  back.stitchPair(14, 14, 5, 72, (i, j) => feather(i, j, wine, wine, rose));
  back.stitchPair(24, 40, 7.4, 48, (i, j) => band(i, j, 9));
  back.stitch(0, 89, 62, 2.4, (i, j) => mountains(i, j, 5, wine, deep));
  for (let x = -27; x <= 27; x += 9) {
    back.stitch(x, 92, 8, 30, (i, j) => {
      const a = Math.abs(i);
      if (a <= 1) return j > 4 ? deep : null;
      const k = mod(j + a, 9);
      return a <= 9 && j > a - 2 && j < 66 && k < 3 ? (k === 1 ? rose : wine) : j > 68 && a < 8 && mod(a + j, 3) ? wine : null;
    });
  }
  back.stitch(0, 124, 62, 6, (i, j) => (j === 0 || j === 14 ? wine : diamond(mod(i, 12) - 6, j - 7, 5) ? (diamond(mod(i, 12) - 6, j - 7, 2) ? null : wine) : null));
  back.neck(backNeck, wine, 0.3);
  // On winged sleeves only the top of the arm and the cuff are worked.
  sleeve.stitch(0, 4, 7, 24, (i, j) => band(i, j, 8));
  sleeve.stitch(0, 49, 18, 5, (i, j) => mountains(i, j, 6, wine, deep));
};

const bethlehem: Draw = (front, back, sleeve) => {
  const black = '#1B1A22';
  const maroon = '#5E1830';
  const red = '#A51E2C';
  const orange = '#D9662B';
  const green = '#4E8577';
  const gold = '#E3B23C';
  const yellow = '#E9C75A';
  const violet = '#6F3A8E';
  // Malak: silk stripes woven with the linen.
  const stripes: [number, number, string][] = [[0, 10, black], [10, 1.2, orange], [11.2, 3.4, maroon], [14.6, 0.9, red], [15.5, 2.8, green], [18.3, 0.9, yellow], [19.2, 4, maroon], [23.2, 1.1, orange], [24.3, 6, black], [30.3, 2, red]];
  for (const cloth of [front, back]) {
    stripes.forEach(([x, w, color]) => cloth.pair(x, 0, w + 0.05, SIZE, color));
    cloth.shape([[28, 40], [80, 40], [80, SIZE], [36, SIZE]], red);
    for (const side of [1, -1]) {
      for (const [x, y, r] of [[37, 120, 4.6], [35, 104, 3.4], [33.5, 90, 2.8]]) watch(cloth, x * side, y, r, [gold, green, orange]);
      for (const y of [58, 68, 78]) for (const x of [31, 34]) cloth.coil(x * side, y, 1.6, x === 31 ? gold : green);
    }
    for (let y = 40; y < 134; y += 1.2) cloth.shape([[28 + (y - 40) * 0.072, y], [29.4 + (y - 40) * 0.072, y + 0.6], [28 + (y - 40) * 0.072, y + 1.2]], yellow);
    cloth.weave(0.05);
  }
  // Chest panel: vase and flowers in silk and gold cord, framed in taffeta.
  front.patch(-18, 0, 36, 7, maroon);
  front.patch(-13.5, 9.5, 27, 28, orange);
  sickles(front, -13.5, 9.5, 27, 28, orange, 1.2);
  [violet, red, yellow, '#C2307A'].forEach((color, k) => {
    for (let a = -12.4 + k * 0.4; a < 12; a += 2.6) {
      front.patch(a + k * 0.65, 10.4 + (k % 2) * 1.3, 0.7, 1.2, color);
      front.patch(a + k * 0.65, 34.2 + (k % 2) * 1.3, 0.7, 1.2, color);
    }
    for (let b = 11 + k * 0.4; b < 36; b += 2.6) front.pair(10.4 + (k % 2) * 1.3, b + k * 0.65, 1.2, 0.7, color);
  });
  front.patch(-9.2, 13.4, 18.4, 20, red);
  front.line([[9.2, 13.4], [9.2, 33.4], [0, 33.4]], gold, 0.4);
  for (const x of [-5.2, 5.2]) for (const y of [18, 27.5]) {
    front.cord(x, y, 2.7, gold, 0.26);
    for (let k = 0; k < 8; k++) front.coil(x + Math.cos((k / 8) * 6.283) * 1.6, y + Math.sin((k / 8) * 6.283) * 1.6, 0.62, k % 2 ? yellow : green, 1.5, 0.15);
  }
  front.line([[0, 32.4], [1.8, 32.4], [1.1, 29.6], [2.2, 27.4]], gold, 0.32);
  front.line([[0.3, 27], [2.4, 22.6], [1, 18.4]], green, 0.24);
  front.coil(0, 24.6, 1.5, gold);
  front.neck(roundNeck(12), gold, 0.35);
  back.patch(-18, 0, 36, 9, maroon);
  back.neck(backNeck, gold, 0.35);
  // Stripes run around the sleeve, under a silk band along the arm.
  for (let y = 0; y < SLEEVE.height; y += 7.5) {
    sleeve.patch(-18, y, 36, 7.5, black);
    sleeve.patch(-18, y + 2, 36, 1.8, maroon);
    sleeve.patch(-18, y + 4.4, 36, 0.5, y % 2 ? yellow : green);
  }
  sleeve.patch(-5.5, 0, 11, SLEEVE.height, orange);
  sleeve.patch(-5.5, 0, 11, 2, red);
  watch(sleeve, 0, 20, 3.6, [gold, green, red]);
  watch(sleeve, 0, 34, 3.6, [gold, violet, red]);
  sleeve.patch(-18, 51, 36, 5, red);
  for (let x = -16; x < 17; x += 3) sleeve.coil(x, 53.5, 1.1, x % 2 ? gold : yellow);
  sleeve.weave(0.05);
};

const khalil: Draw = (front, back, sleeve) => {
  const red = '#8C1A2E';
  const dark = '#561020';
  const violet = '#9A3D86';
  const cream = '#CDB48C';
  for (const cloth of [front, back, sleeve]) cloth.weave(0.1);
  front.patch(-15, 0, 30, 13, '#15161F');
  front.patch(-14.5, 12, 29, 30, '#1C1420');
  front.stitch(0, 11, 28, 30, (i, j) => {
    const a = Math.abs(i);
    if (a > 33 || j > 72) return mod(a + j, 3) ? dark : red;
    // Rows of small crossed squares, with a pointed frame closing over them.
    const v = Math.abs(a - (64 - j) * 0.8);
    if (j > 22 && v < 1.4) return violet;
    if (j > 22 && v < 4) return mod(a + j, 2) ? dark : red;
    const x = mod(a, 6);
    const y = mod(j, 6);
    if (x === 0 || y === 0) return dark;
    return x === y || x === 6 - y ? (mod(Math.floor(j / 6) + Math.floor(a / 6), 4) === 0 ? cream : violet) : red;
  });
  front.neck(roundNeck(15), '#D9713A', 0.9);
  const vine = (i: number, j: number): Paint => {
    const a = i - Math.round(Math.sin(j * 0.16) * 3);
    if (a === 0) return violet;
    const k = mod(j, 13);
    const leaf = Math.abs(a) - 5;
    return Math.abs(leaf) + Math.abs(k - 6) < 4 ? (Math.abs(leaf) + Math.abs(k - 6) < 2 ? cream : red) : null;
  };
  for (const cloth of [front, back]) {
    cloth.stitchPair(29, 46, 5.6, 88, vine);
    cloth.stitchPair(35, 50, 5, 84, (i, j) => (Math.abs(i) === 6 ? violet : mod(i + j, 8) === 4 || mod(i - j, 8) === 4 ? red : diamond(mod(i, 8) - 4, mod(j, 8) - 4, 1) ? cream : null));
    cloth.stitchPair(41, 56, 5, 78, vine);
  }
  // The back carries the work that the front leaves plain.
  back.stitch(0, 78, 48, 52, (i, j) => {
    const x = mod(i, 20) - 10;
    if (Math.abs(x) === 10) return violet;
    const k = mod(j, 18) - 9;
    if (diamond(x, k, 7)) return diamond(x, k, 2) ? cream : diamond(x, k, 5) && !diamond(x, k, 3) ? dark : red;
    return mod(x + k, 5) === 0 ? red : null;
  });
  back.stitch(0, 74, 48, 3.6, (i, j) => mountains(i, j, 8, red, violet));
  back.neck(backNeck, '#D9713A', 0.6);
};

const beersheba: Draw = (front, back, sleeve) => {
  const red = '#A01D33';
  const deep = '#5F1022';
  const blue = '#2B4C86';
  const yellow = '#D3A33C';
  const green = '#3F7A55';
  for (const cloth of [front, back, sleeve]) cloth.weave(0.05);
  front.patch(-13.5, 6, 27, 26, deep);
  front.stitch(0, 6, 26.5, 26, (i, j) => {
    const a = mod(i + 11, 22) - 11;
    const b = mod(j, 22) - 11;
    const d = Math.abs(a) + Math.abs(b);
    if (d === 11 || d === 10) return mod(a, 2) ? '#E0CFA6' : yellow;
    if (d > 11) return mod(a + b, 4) === 0 ? deep : red;
    if (d === 8) return deep;
    return (a > 0) === (b > 0) && d < 7 ? '#2B0A12' : red;
  });
  front.neck(roundNeck(11), yellow, 0.6);
  const bars = (cloth: Cloth, top: number, full: boolean) => {
    const rows: ((i: number, j: number) => Paint)[] = [
      (i, j) => { const x = Math.abs(mod(i, 10) - 5); return j < 5 ? (x <= 4 - j ? red : null) : x <= j - 5 ? red : null; },
      (i, j) => (Math.abs(Math.abs(mod(i, 14) - 7) + Math.abs(j - 5) - 5) < 1.5 ? (mod(Math.floor(i / 14), 5) === 2 ? yellow : red) : diamond(mod(i, 14) - 7, j - 5, 1) ? green : null),
      (i, j) => { const x = Math.abs(mod(i, 10) - 5); return Math.abs(j - 5) + x < 5 ? (x < 2 && Math.abs(j - 5) < 2 ? blue : red) : null; },
      (i, j) => (Math.abs(mod(i, 12) - 6 - 0) === Math.abs(j - 5) || j === 0 ? red : null),
    ];
    for (let k = 0; k < (full ? 10 : 8); k++) cloth.stitch(0, top + k * 5, 52, 4.4, rows[mod(k, 4)]);
  };
  bars(front, 84, false);
  bars(back, 62, true);
  const cross = (i: number, j: number): Paint => {
    const a = Math.abs(i);
    const b = Math.abs(j - 40);
    if (Math.abs(a - b * 0.5) < 2.4 && b < 38) return mod(b, 24) > 20 ? yellow : red;
    if (b < 3 || a < 2) return mod(a + b, 6) < 4 ? red : null;
    // Small stepped triangles fill the space between the arms.
    return mod(a, 10) + mod(b, 10) < 5 ? (mod(Math.floor(b / 10), 4) === 2 ? green : red) : null;
  };
  for (const cloth of [front, back]) {
    cloth.stitchPair(35, 58, 16, 32, cross);
    cloth.stitchPair(35, 91, 16, 32, cross);
    // The hem is filled with running stitch in blue, against wear and the evil eye.
    cloth.patch(-75, 126, 150, 14, blue);
    for (let y = 126.6; y < 140; y += 0.8) for (let x = -75; x < 75; x += 1.6) cloth.patch(x + (Math.round(y * 10) % 16 ? 0.8 : 0), y, 1, 0.22, '#17305C');
  }
  back.neck(backNeck, yellow, 0.6);
  sleeve.stitch(0, 3, 8, 44, (i, j) => { const x = Math.abs(mod(i, 10) - 5); const k = mod(j, 10); return x <= (k < 5 ? k : 9 - k) ? (mod(Math.floor(j / 10), 4) === 3 ? '#7B2C5E' : red) : null; });
  // Silk strips close the upper half of the cuff. Below it runs a thin red edge.
  sleeve.patch(-18, 55.2, 36, 0.8, red);
  sleeve.patch(-8, 51, 16, 2.6, '#CF7A2A');
  sleeve.patch(-8, 53.6, 16, 2.4, yellow);
};

const jericho: Draw = (front, back, sleeve) => {
  const violet = '#8E2F63';
  const red = '#A5283A';
  for (const cloth of [front, back, sleeve]) cloth.weave(0.05);
  // Nearly plain: this dress speaks through its length and folds.
  front.line([[1.3, 6], [1.3, 34], [0, 35]], red, 0.28);
  front.line([[2, 6], [2, 35], [0, 36]], violet, 0.18);
  for (const cloth of [front, back]) {
    cloth.line([[16, 8], [18, 110]], violet, 0.16);
    cloth.stitchPair(16.6, 10, 1.2, 26, (i, j) => (mod(j, 6) < 4 && i === 0 ? red : null));
  }
  front.neck(roundNeck(24), violet, 0.3);
  back.neck(backNeck, violet, 0.3);
  sleeve.line([[3, 0], [3, 56]], violet, 0.16);
  sleeve.patch(-18, 54.4, 36, 1.6, '#26407C');
};

const nablus: Draw = (front, back, sleeve) => {
  const stripe = (cloth: Cloth) => {
    for (let x = -cloth.width / 2; x < cloth.width / 2; x += 1.1) {
      cloth.patch(x, 0, 0.26, cloth.height, '#C9BE54');
      cloth.patch(x + 0.55, 0, 0.18, cloth.height, '#1E4524');
    }
    cloth.weave(0.05);
  };
  stripe(front);
  stripe(back);
  // On the front cloth, x counts from the open edge, which has a dark binding.
  front.patch(0, 0, 1.2, SIZE, '#1A2A33');
  for (let y = 4; y < 46; y += 1.3) front.patch(1.5, y, 0.7, 0.28, '#D8CB72');
  back.patch(-9, 0, 18, 1.6, '#1A2A33');
  for (let y = 0; y < SLEEVE.height; y += 1.1) {
    sleeve.patch(-18, y, 36, 0.26, '#C9BE54');
    sleeve.patch(-18, y + 0.55, 36, 0.18, '#1E4524');
  }
  sleeve.weave(0.05);
};

const jalil: Draw = (front, back, sleeve) => {
  const red = '#A3243A';
  const orange = '#DA7A2E';
  const green = '#4B8055';
  const violet = '#6E3F86';
  const pink = '#CB5C84';
  const cream = '#D9C08A';
  for (const cloth of [front, back, sleeve]) cloth.weave(0.06);
  const branch = (cloth: Cloth, x: number, top: number, bottom: number, both: boolean) => {
    const paint = (i: number, j: number): Paint => {
      const wave = Math.abs(mod(j, 28) - 14) - 7;
      const a = i - wave;
      if (Math.abs(a) < 1) return cream;
      const k = mod(j, 14) - 7;
      const b = Math.abs(a) - 5;
      const tone = [orange, green, pink, violet, red][mod(Math.floor(j / 14) + (a > 0 ? 2 : 0), 5)];
      return Math.abs(b) + Math.abs(k) < 5 && k + Math.abs(b) < 3 ? tone : null;
    };
    if (both) cloth.stitchPair(x, top, 9, bottom - top, paint);
    else cloth.stitch(x, top, 9, bottom - top, paint);
  };
  // x counts from the open edge. A slanted chest panel with white buttons.
  front.patch(1.2, 9, 10, 31, '#221522');
  front.stitch(6.2, 9, 10, 31, (i, j) => {
    if (Math.abs(i) > 11 || j < 1 || j > 75) return cream;
    const c = mod(j - i, 25);
    return mod(j + i, 4) < 1 ? null : c < 5 ? orange : c < 10 ? violet : c < 15 ? green : c < 20 ? red : pink;
  });
  front.run((g) => {
    g.fillStyle = '#F4EFE2';
    for (const [x, y] of [[3, 14], [9, 21], [3, 29], [9, 37]]) {
      g.beginPath();
      g.arc((x + SIZE / 2) * PX, y * PX, 4.5, 0, Math.PI * 2);
      g.fill();
    }
  });
  front.patch(0, 0, 0.7, SIZE, orange);
  for (let y = 44; y < 124; y += 2.2) front.patch(0.2, y, 2.2, 1.1, [red, orange, green, pink][Math.round(y / 2.2) % 4]);
  branch(front, 7, 46, 120, false);
  front.stitch(13, 46, 1.6, 74, (i, j) => (mod(j, 4) < 2 === (i > 0) ? orange : red));
  branch(front, 20, 50, 120, false);
  branch(front, 32, 60, 120, false);
  // Back: sickles and feathers.
  back.stitch(0, 40, 2.4, 80, (i, j) => (mod(j + Math.abs(i) * 2, 6) < 3 ? red : orange));
  branch(back, 10, 46, 120, true);
  branch(back, 23, 50, 120, true);
  branch(back, 36, 60, 120, true);
  back.stitch(0, 6, 30, 5, (i, j) => mountains(i, j, 8, red, orange));
  for (const cloth of [front, back]) {
    cloth.stitch(0, 118, 140, 3, (i, j) => (mod(i + j, 6) < 3 ? red : mod(i - j, 6) < 2 ? orange : null));
  }
  branch(sleeve, 0, 4, 46, false);
  sleeve.stitch(0, 49, 34, 6, (i, j) => (j === 0 || j === 14 ? cream : mod(i + j, 10) < 3 ? orange : mod(i - j, 10) < 3 ? red : mod(i + j, 10) < 5 ? violet : null));
};

export const DRAWINGS: Record<string, { base: string; sleeve?: string; draw: Draw }> = {
  gaza: { base: '#191B36', draw: gaza },
  majdal: { base: '#14161F', draw: majdal },
  isdud: { base: '#12131C', draw: isdud },
  dajan: { base: '#EFE6D3', draw: dajan },
  ramla: { base: '#E6D6B0', draw: ramla },
  quds: { base: '#D3A34D', draw: quds },
  ramallah: { base: '#F0E9DA', draw: ramallah },
  bethlehem: { base: '#1B1A22', draw: bethlehem },
  khalil: { base: '#35516B', draw: khalil },
  beersheba: { base: '#16161B', draw: beersheba },
  jericho: { base: '#15151A', draw: jericho },
  nablus: { base: '#3F7D35', draw: nablus },
  jalil: { base: '#14141B', draw: jalil },
};

/** Draws one dress. Returns textures for the front, the back and the sleeves. */
export async function drawCity(id: string) {
  const { base, sleeve, draw } = DRAWINGS[id];
  const front = new Cloth(SIZE, SIZE, base);
  const back = new Cloth(SIZE, SIZE, base);
  const arm = new Cloth(SLEEVE.width, SLEEVE.height, sleeve ?? base);
  // Each dress is drawn once, then replayed onto its cloth a few milliseconds at a time.
  const jobs: (() => void)[] = [];
  for (const cloth of [front, back, arm]) cloth.defer(jobs);
  draw(front, back, arm);
  let since = performance.now();
  for (const job of jobs) {
    job();
    if (performance.now() - since > 7) {
      await breathe();
      since = performance.now();
    }
  }
  return { front: front.texture(), back: back.texture(), sleeve: arm.texture() };
}
