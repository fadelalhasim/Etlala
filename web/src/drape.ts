import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RepeatWrapping, RGBAFormat, Vector3, type BufferGeometry } from 'three';

/**
 * Live cloth for trains and veils. A coarse net of points falls, drags on the
 * floor and follows the hand. The fine folds of the model ride on it: the net only
 * sends each part of the model how far it moved and how it tilted.
 */

const GRAVITY = 9.8;
const STEP = 1 / 60;
/** Seconds of stillness after which the cloth is left alone. */
const SETTLED = 3.2;

export interface Pose { turn: number; lag: number; lift: number; lean: number }

interface Options {
  columns: number;
  rows: number;
  /** 0 keeps its sewn shape, 1 hangs and drags freely. Gets the point and its place from top to hem. */
  free: (x: number, y: number, z: number, down: number) => number;
  /** Radius of what is underneath, by angle and height, so cloth rests on it. */
  under: (angle: number, height: number) => number;
  /** Where the cloth is held when raised without a hand: a net point and its place in the gown's own space. */
  raise: { column: number; row: number; to: [number, number, number]; span: number };
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const below = (y: number) => {
  const h = clamp((1.075 - y) / 1.075, 0, 1);
  return h * h * (3 - 2 * h);
};

export class Drape {
  readonly uniforms;
  readonly free: Float32Array;
  /** Net points in the room, relative to where the gown stands. */
  readonly points: Float32Array;
  raised = false;
  private before: Float32Array;
  private rest: Float32Array;
  private restNormal: Float32Array;
  private normal: Float32Array;
  private local: Float32Array;
  private links: Int32Array;
  private lengths: Float32Array;
  private threads = 0;
  private slack: Float32Array;
  private move: Uint16Array;
  private twist: Uint16Array;
  private held = -1;
  private readonly hand = new Vector3();
  private reach = 0;
  private anchor = 0;
  /** 1 while in the hand, easing to 0 as the cloth settles back where it was laid. */
  private loose = 0;
  private spare = 0;
  private quiet = 0;
  private turned = NaN;
  private widest = 0;
  private readonly columns: number;
  private readonly rows: number;
  private readonly closed: boolean;

  constructor(geometry: BufferGeometry, private options: Options) {
    const { rows: fineRows, across, closed } = geometry.userData as { rows: number; across: number; closed: boolean };
    const { columns, rows } = options;
    this.columns = columns;
    this.rows = rows;
    this.closed = closed;
    const count = columns * rows;
    const fine = geometry.getAttribute('position').array as Float32Array;
    this.rest = new Float32Array(count * 3);
    this.free = new Float32Array(count);

    for (let r = 0; r < rows; r++) {
      const fr = (r / (rows - 1)) * (fineRows - 1);
      const r0 = Math.min(fineRows - 2, Math.floor(fr));
      for (let c = 0; c < columns; c++) {
        const fc = (c / (closed ? columns : columns - 1)) * (across - 1);
        const c0 = Math.min(across - 2, Math.floor(fc));
        for (let axis = 0; axis < 3; axis++) {
          const at = (a: number, b: number) => fine[(a * across + b) * 3 + axis];
          const top = at(r0, c0) + (at(r0, c0 + 1) - at(r0, c0)) * (fc - c0);
          const low = at(r0 + 1, c0) + (at(r0 + 1, c0 + 1) - at(r0 + 1, c0)) * (fc - c0);
          this.rest[(r * columns + c) * 3 + axis] = top + (low - top) * (fr - r0);
        }
        const i = r * columns + c;
        this.free[i] = options.free(this.rest[i * 3], this.rest[i * 3 + 1], this.rest[i * 3 + 2], r / (rows - 1));
      }
    }
    // Blur the border between sewn and loose, so lifting bends the skirt instead of creasing it.
    for (let pass = 0; pass < 5; pass++) {
      const from = this.free.slice();
      for (let r = 1; r < rows; r++) for (let c = 0; c < columns; c++) {
        const i = r * columns + c;
        const left = from[r * columns + this.wrap(c - 1)];
        const right = from[r * columns + this.wrap(c + 1)];
        const up = from[i - columns];
        const down = from[Math.min(rows - 1, r + 1) * columns + c];
        this.free[i] = from[i] * 0.4 + (left + right + up + down) * 0.15;
      }
    }
    for (let c = 0; c < columns; c++) this.free[c] = 0;

    for (let angle = 0; angle < 6.28; angle += 0.13) for (let y = 0; y < 1.6; y += 0.025) this.widest = Math.max(this.widest, options.under(angle, y));

    this.points = this.rest.slice();
    this.before = this.rest.slice();
    this.local = this.rest.slice();

    const links: number[] = [];
    const slack: number[] = [];
    const join = (r: number, c: number, dr: number, dc: number, give: number) => {
      const r2 = r + dr;
      const c2 = c + dc;
      if (r2 < 0 || r2 >= rows || (!closed && (c2 < 0 || c2 >= columns))) return;
      const a = r * columns + c;
      const b = r2 * columns + this.wrap(c2);
      if (this.free[a] < 0.02 && this.free[b] < 0.02) return;
      links.push(a, b);
      slack.push(give);
    };
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      join(r, c, 1, 0, 0.5);
      join(r, c, 0, 1, 0.35);
    }
    // Threads keep the cloth's size, so they are solved every pass. Stiffness needs fewer.
    this.threads = slack.length;
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      join(r, c, 1, 1, 0.12);
      join(r, c, 1, -1, 0.12);
      join(r, c, 2, 0, 0.06);
      join(r, c, 0, 2, 0.04);
    }
    this.links = Int32Array.from(links);
    this.slack = Float32Array.from(slack);
    this.lengths = new Float32Array(slack.length);
    for (let k = 0; k < slack.length; k++) this.lengths[k] = this.gap(this.rest, links[k * 2], links[k * 2 + 1]);

    this.restNormal = this.normals(this.rest, new Float32Array(count * 3));
    this.normal = new Float32Array(count * 3);
    this.move = new Uint16Array(count * 4);
    this.twist = new Uint16Array(count * 4);
    const one = DataUtils.toHalfFloat(1);
    for (let i = 0; i < count; i++) this.twist[i * 4 + 3] = one;
    const net = (data: Uint16Array) => {
      const texture = new DataTexture(data, columns, rows, RGBAFormat, HalfFloatType);
      texture.magFilter = texture.minFilter = LinearFilter;
      texture.wrapS = closed ? RepeatWrapping : ClampToEdgeWrapping;
      texture.needsUpdate = true;
      return texture;
    };
    this.uniforms = { uMove: { value: net(this.move) }, uTwist: { value: net(this.twist) }, uGrid: { value: new Vector3(columns, rows, closed ? 1 : 0) } };
  }

  private wrap(c: number) {
    return this.closed ? (c + this.columns) % this.columns : clamp(c, 0, this.columns - 1);
  }

  private gap(points: Float32Array, a: number, b: number) {
    return Math.hypot(points[a * 3] - points[b * 3], points[a * 3 + 1] - points[b * 3 + 1], points[a * 3 + 2] - points[b * 3 + 2]);
  }

  private normals(points: Float32Array, out: Float32Array) {
    const { columns, rows } = this;
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      const up = Math.max(0, r - 1) * columns + c;
      const down = Math.min(rows - 1, r + 1) * columns + c;
      const left = r * columns + this.wrap(c - 1);
      const right = r * columns + this.wrap(c + 1);
      const ax = points[down * 3] - points[up * 3];
      const ay = points[down * 3 + 1] - points[up * 3 + 1];
      const az = points[down * 3 + 2] - points[up * 3 + 2];
      const bx = points[right * 3] - points[left * 3];
      const by = points[right * 3 + 1] - points[left * 3 + 1];
      const bz = points[right * 3 + 2] - points[left * 3 + 2];
      const x = ay * bz - az * by;
      const y = az * bx - ax * bz;
      const z = ax * by - ay * bx;
      const length = Math.hypot(x, y, z) || 1;
      const i = (r * columns + c) * 3;
      out[i] = x / length;
      out[i + 1] = y / length;
      out[i + 2] = z / length;
    }
    return out;
  }

  // Hands ----------------------------------------------------------------------
  get inHand() {
    return this.held >= 0 && !this.raised;
  }

  grab(index: number) {
    this.raised = false;
    this.take(index);
    this.hand.fromArray(this.points, index * 3);
  }

  private take(index: number) {
    this.held = index;
    this.loose = 1;
    this.quiet = 0;
    // Cloth does not stretch, so the hand can only go as far as the piece reaches.
    const { columns } = this;
    let reach = 0;
    let i = index;
    while (i >= columns && this.free[i] > 0.04) {
      reach += this.gap(this.rest, i, i - columns);
      i -= columns;
    }
    this.anchor = i;
    this.reach = Math.max(0.25, reach * 1.05);
  }

  moveHand(x: number, y: number, z: number) {
    this.hand.set(x, Math.max(0.03, y), z);
    this.quiet = 0;
  }

  drop() {
    this.held = -1;
    this.raised = false;
    this.quiet = 0;
  }

  /** Lifts and holds the cloth without a hand, for the button. */
  raise(on: boolean) {
    if (!on) return this.drop();
    const { column, row } = this.options.raise;
    this.take(row * this.columns + column);
    this.raised = true;
    this.hand.fromArray(this.points, this.held * 3);
  }

  // Time -------------------------------------------------------------------------
  step(dt: number, pose: Pose) {
    const still = pose.lag * pose.lag + pose.lift * pose.lift + pose.lean * pose.lean < 1e-7;
    const laid = this.raised || (this.held < 0 && this.loose < 0.004);
    this.quiet = laid && still && pose.turn === this.turned ? this.quiet + dt : 0;
    this.turned = pose.turn;
    if (this.quiet > SETTLED) return;
    // Screens draw at almost, not exactly, 60 a second. Matching them keeps the movement even.
    this.spare = Math.min(this.spare + (Math.abs(dt - STEP) < STEP * 0.25 ? STEP : dt), STEP * 2);
    let ticked = false;
    while (this.spare >= STEP * 0.999) {
      this.spare -= STEP;
      this.tick(pose);
      ticked = true;
    }
    if (ticked) this.send(pose.turn);
  }

  private tick(pose: Pose) {
    const { points, before, rest, free, links, lengths, slack, columns } = this;
    const count = free.length;
    // Movement dies away before the cloth is left alone, so it never stops short.
    const keep = 0.98 - 0.2 * clamp(this.quiet / SETTLED, 0, 1);
    const firm = 1 - Math.exp(-34 * STEP);
    const homing = (1 - Math.exp(-1.5 * STEP)) * (1 - this.loose) ** 2;
    if (this.held < 0) this.loose = Math.max(0, this.loose - STEP * 0.75);

    for (let i = columns; i < count; i++) {
      const x = i * 3;
      const f = free[i];
      const fall = below(rest[x + 1]);
      const grow = 1 + pose.lift * fall;
      const angle = pose.turn + pose.lag * fall;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const gx = (cos * rest[x] + sin * rest[x + 2]) * grow + pose.lean * fall;
      const gy = rest[x + 1] + pose.lift * 0.42 * fall * fall * (1 - f);
      const gz = (cos * rest[x + 2] - sin * rest[x]) * grow;
      if (f < 0.02) {
        points[x] = before[x] = gx;
        points[x + 1] = before[x + 1] = gy;
        points[x + 2] = before[x + 2] = gz;
        continue;
      }
      let vx = (points[x] - before[x]) * keep;
      let vy = (points[x + 1] - before[x + 1]) * keep;
      let vz = (points[x + 2] - before[x + 2]) * keep;
      const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (speed > 0.09) {
        const slow = 0.09 / speed;
        vx *= slow;
        vy *= slow;
        vz *= slow;
      }
      // Laid-out folds hold each point a little off the floor.
      const ground = Math.max(0.004, Math.min(rest[x + 1], 0.07));
      if (points[x + 1] <= ground + 0.004) {
        vx *= 0.62;
        vz *= 0.62;
      }
      before[x] = points[x];
      before[x + 1] = points[x + 1];
      before[x + 2] = points[x + 2];
      const pull = firm * (1 - f) ** 1.6 + homing * f;
      points[x] += vx + (gx - points[x]) * pull;
      points[x + 2] += vz + (gz - points[x + 2]) * pull;
      points[x + 1] += vy - GRAVITY * f * STEP * STEP + (gy - points[x + 1]) * (firm * (1 - f) ** 1.6 + homing * f * 0.6);
    }
    for (let c = 0; c < columns; c++) {
      const x = c * 3;
      const cos = Math.cos(pose.turn);
      const sin = Math.sin(pose.turn);
      points[x] = before[x] = cos * rest[x] + sin * rest[x + 2];
      points[x + 1] = before[x + 1] = rest[x + 1];
      points[x + 2] = before[x + 2] = cos * rest[x + 2] - sin * rest[x];
    }

    if (this.held >= 0) this.follow(pose.turn);
    for (let pass = 0; pass < 5; pass++) {
      const last = pass % 2 === 0 ? lengths.length : this.threads;
      for (let k = 0; k < last; k++) {
        const a = links[k * 2];
        const b = links[k * 2 + 1];
        const wa = a === this.held ? 0 : free[a];
        const wb = b === this.held ? 0 : free[b];
        const total = wa + wb;
        if (total < 0.001) continue;
        const dx = points[b * 3] - points[a * 3];
        const dy = points[b * 3 + 1] - points[a * 3 + 1];
        const dz = points[b * 3 + 2] - points[a * 3 + 2];
        const length = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const off = (length - lengths[k]) / length;
        // Cloth resists pulling far more than bunching up.
        const give = (off > 0 ? slack[k] : slack[k] * 0.35) * off * 1.9 / total;
        points[a * 3] += dx * give * wa * 0.5;
        points[a * 3 + 1] += dy * give * wa * 0.5;
        points[a * 3 + 2] += dz * give * wa * 0.5;
        points[b * 3] -= dx * give * wb * 0.5;
        points[b * 3 + 1] -= dy * give * wb * 0.5;
        points[b * 3 + 2] -= dz * give * wb * 0.5;
      }
      if (pass % 2 === 0) this.collide(pose.turn);
    }
  }

  /** Brings the held point toward the hand, within the length of the cloth. */
  private follow(turn: number) {
    const { points, held, hand } = this;
    if (this.raised) {
      const [x, y, z] = this.options.raise.to;
      hand.set(Math.cos(turn) * x + Math.sin(turn) * z, y, Math.cos(turn) * z - Math.sin(turn) * x);
    }
    const a = this.anchor * 3;
    let dx = hand.x - points[a];
    let dy = hand.y - points[a + 1];
    let dz = hand.z - points[a + 2];
    const far = Math.hypot(dx, dy, dz);
    if (far > this.reach) {
      dx *= this.reach / far;
      dy *= this.reach / far;
      dz *= this.reach / far;
    }
    const speed = this.raised ? 0.05 : 0.22;
    const { columns, rows } = this;
    const row = Math.floor(held / columns);
    const column = held % columns;
    // A hand gathers a fold of cloth, not a single thread, so the lift has no sharp peak.
    const span = this.raised ? this.options.raise.span : 2;
    for (let r = -1; r <= 1; r++) for (let c = -span; c <= span; c++) {
      if (row + r < 1 || row + r >= rows || (!this.closed && (column + c < 0 || column + c >= columns))) continue;
      const i = ((row + r) * columns + this.wrap(column + c)) * 3;
      const share = (r === 0 ? 1 - 0.55 * Math.abs(c) / (span + 1) : 0.4 * (1 - Math.abs(c) / (span + 1))) * speed;
      const droop = 0.05 * (Math.abs(c) / span) ** 2;
      const ox = this.rest[i] - this.rest[held * 3];
      const oz = this.rest[i + 2] - this.rest[held * 3 + 2];
      points[i] += (points[a] + dx + ox * 0.42 - points[i]) * share;
      points[i + 1] += (points[a + 1] + dy - droop - points[i + 1]) * share;
      points[i + 2] += (points[a + 2] + dz + oz * 0.42 - points[i + 2]) * share;
    }
    for (let axis = 0; axis < 3; axis++) this.before[held * 3 + axis] = points[held * 3 + axis];
  }

  private collide(turn: number) {
    const { points, free, rest, columns } = this;
    for (let i = columns; i < free.length; i++) {
      if (free[i] < 0.02) continue;
      const x = i * 3;
      const ground = Math.max(0.004, Math.min(rest[x + 1], 0.07));
      if (points[x + 1] < ground) points[x + 1] = ground;
      const radius = Math.sqrt(points[x] * points[x] + points[x + 2] * points[x + 2]);
      if (radius > this.widest) continue;
      const least = this.options.under(Math.atan2(points[x], points[x + 2]) - turn, points[x + 1]);
      if (radius < least) {
        const push = 1 + ((least - radius) / Math.max(radius, 0.01)) * 0.6;
        points[x] *= push;
        points[x + 2] *= push;
      }
    }
  }

  /** Writes movement and tilt for the model's shader, in the gown's own space. */
  private send(turn: number) {
    const { points, rest, local, move, twist, restNormal, normal } = this;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const half = DataUtils.toHalfFloat;
    for (let i = 0; i < this.free.length; i++) {
      const x = i * 3;
      local[x] = cos * points[x] - sin * points[x + 2];
      local[x + 1] = points[x + 1];
      local[x + 2] = cos * points[x + 2] + sin * points[x];
      for (let axis = 0; axis < 3; axis++) move[i * 4 + axis] = half(local[x + axis] - rest[x + axis]);
    }
    this.normals(local, normal);
    for (let i = 0; i < this.free.length; i++) {
      const x = i * 3;
      const ax = restNormal[x];
      const ay = restNormal[x + 1];
      const az = restNormal[x + 2];
      const bx = normal[x];
      const by = normal[x + 1];
      const bz = normal[x + 2];
      const w = 1.0001 + ax * bx + ay * by + az * bz;
      const qx = ay * bz - az * by;
      const qy = az * bx - ax * bz;
      const qz = ax * by - ay * bx;
      const length = Math.hypot(qx, qy, qz, w);
      twist[i * 4] = half(qx / length);
      twist[i * 4 + 1] = half(qy / length);
      twist[i * 4 + 2] = half(qz / length);
      twist[i * 4 + 3] = half(w / length);
    }
    this.uniforms.uMove.value.needsUpdate = this.uniforms.uTwist.value.needsUpdate = true;
  }

  dispose() {
    this.uniforms.uMove.value.dispose();
    this.uniforms.uTwist.value.dispose();
  }
}

/** Widest radius of the given pieces by angle and height, for cloth that lies over them. */
export function silhouette(pieces: BufferGeometry[], top: number, gap: number) {
  const around = 48;
  const levels = 60;
  const table = new Float32Array(around * levels);
  for (const piece of pieces) {
    const at = piece.getAttribute('position').array as Float32Array;
    for (let i = 0; i < at.length; i += 3) {
      const level = Math.floor((at[i + 1] / top) * levels);
      if (level < 0 || level >= levels) continue;
      const angle = Math.round(((Math.atan2(at[i], at[i + 2]) / (Math.PI * 2) + 1) % 1) * around) % around;
      table[level * around + angle] = Math.max(table[level * around + angle], Math.hypot(at[i], at[i + 2]));
    }
  }
  return (angle: number, height: number, trainless = false) => {
    if (height >= top || height < 0) return 0;
    // Close to the floor the widest point is the train itself, so look a little higher.
    const level = Math.floor((Math.max(height, trainless ? 0 : 0.14) / top) * levels);
    const turn = ((angle / (Math.PI * 2)) % 1 + 1) % 1;
    const widest = table[Math.min(levels - 1, level) * around + (Math.round(turn * around) % around)];
    return widest ? widest + gap : 0;
  };
}

/** The skirt without its train: the same width all round as it has in front. */
export function frontWidth(skirt: BufferGeometry) {
  const at = skirt.getAttribute('position').array as Float32Array;
  const levels = 40;
  const sum = new Float32Array(levels);
  const count = new Float32Array(levels);
  for (let i = 0; i < at.length; i += 3) {
    if (at[i + 2] < 0.02 * Math.abs(at[i])) continue;
    const level = clamp(Math.floor((at[i + 1] / 1.1) * levels), 0, levels - 1);
    sum[level] += Math.hypot(at[i], at[i + 2]);
    count[level]++;
  }
  let last = 0.15;
  const width = new Float32Array(levels);
  for (let level = levels - 1; level >= 0; level--) {
    if (count[level]) last = sum[level] / count[level];
    width[level] = last;
  }
  return (height: number) => (height > 1.09 ? 0 : width[clamp(Math.floor((height / 1.1) * levels), 0, levels - 1)]);
}
