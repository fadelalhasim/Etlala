import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshDepthMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, RGBADepthPacking, SRGBColorSpace, TorusGeometry, Vector2, type Material, type Texture,
} from 'three';
import { SIZE, drawCity } from './cloth';
import type { FabricId, Gown } from './data';
import { CITIES } from './heritage';
import { laceTexture, tatreezTexture } from './textures';

const BASE = `${import.meta.env.BASE_URL}models/`;
const WAIST = 1.075;

interface Piece { name: string; rows: number; cols: number; closed: boolean; at: number; low: number[]; span: number[]; flatAt?: number; down?: number[] }
type Manifest = Record<string, Piece[]>;

let manifest: Promise<Manifest> | undefined;
const readManifest = (): Promise<Manifest> => (manifest ??= fetch(`${BASE}models.json`).then((response) => {
  if (!response.ok) throw new Error(`models.json: ${response.status}`);
  return response.json();
}).catch((error) => {
  manifest = undefined;
  throw error;
}));

/** Turns one packed grid into geometry with smooth normals and baked shade. */
function pieceGeometry(buffer: ArrayBuffer, piece: Piece) {
  const { rows, cols, closed, low, span } = piece;
  const packed = new Uint16Array(buffer, piece.at, rows * cols * 3);
  const shadeIn = new Uint8Array(buffer, piece.at + rows * cols * 6, rows * cols);
  const across = closed ? cols + 1 : cols;
  const position = new Float32Array(rows * across * 3);
  const normal = new Float32Array(position.length);
  const color = new Float32Array(position.length);
  const uv = new Float32Array(rows * across * 2);
  // Column 0 of the model faces forward. Shifting by half puts the texture seam at the back.
  const source = (column: number) => (closed ? (column + cols / 2) % cols : column);

  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < across; k++) {
      const from = r * cols + source(k);
      const to = r * across + k;
      for (let axis = 0; axis < 3; axis++) position[to * 3 + axis] = (packed[from * 3 + axis] / 65535) * span[axis] + low[axis];
      const shade = 0.42 + 0.58 * (shadeIn[from] / 255) ** 1.25;
      color[to * 3] = shade;
      color[to * 3 + 1] = color[to * 3 + 2] = shade * (0.97 + 0.03 * shade);
      uv[to * 2] = k / (across - 1);
      uv[to * 2 + 1] = 1 - r / (rows - 1);
    }
  }

  const at = (r: number, k: number, axis: number) => {
    const column = closed ? (k + cols) % cols : Math.min(across - 1, Math.max(0, k));
    return position[(Math.min(rows - 1, Math.max(0, r)) * across + column) * 3 + axis];
  };
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < across; k++) {
      const down = [0, 1, 2].map((axis) => at(r + 1, k, axis) - at(r - 1, k, axis));
      const side = [0, 1, 2].map((axis) => at(r, k + 1, axis) - at(r, k - 1, axis));
      const x = down[1] * side[2] - down[2] * side[1];
      const y = down[2] * side[0] - down[0] * side[2];
      const z = down[0] * side[1] - down[1] * side[0];
      const length = Math.hypot(x, y, z) || 1;
      normal.set([x / length, y / length, z / length], (r * across + k) * 3);
    }
  }

  const index = new Uint16Array((rows - 1) * (across - 1) * 6);
  let i = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let k = 0; k < across - 1; k++) {
      const a = r * across + k;
      const b = a + across;
      index.set([a, b, b + 1, a, b + 1, a + 1], i);
      i += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('color', new BufferAttribute(color, 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(new BufferAttribute(index, 1));
  if (piece.flatAt !== undefined && piece.down) {
    const flatIn = new Uint16Array(buffer, piece.flatAt, rows * cols);
    const flat = new Float32Array(rows * across);
    for (let r = 0; r < rows; r++) for (let k = 0; k < across; k++) flat[r * across + k] = flatIn[r * cols + source(k)] / 65535;
    geometry.userData = { rows, across, closed, flat, down: piece.down };
  }
  return geometry;
}

/**
 * Splits a garment into its front and back cloth. Texture coordinates are real
 * distances on the uncut cloth, so a straight stripe stays straight in the weave.
 */
function cutPanels(whole: BufferGeometry) {
  const { rows, across, closed, flat, down } = whole.userData as { rows: number; across: number; closed: boolean; flat: Float32Array; down: number[] };
  const cols = closed ? across - 1 : across;
  const quarter = cols / 4;
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  // In a closed dress the front is in the middle. In an open coat it is the two ends.
  const panels: { side: 'front' | 'back'; columns: number[]; sign: (k: number) => number }[] = closed
    ? [
        { side: 'front', columns: range(quarter, quarter * 3), sign: (k) => (k < quarter * 2 ? -1 : 1) },
        { side: 'back', columns: range(-quarter, quarter), sign: (k) => (k < 0 ? 1 : -1) },
      ]
    : [
        { side: 'front', columns: range(0, quarter), sign: () => 1 },
        { side: 'front', columns: range(cols - 1 - quarter, cols - 1), sign: () => 1 },
        { side: 'back', columns: range(quarter, cols - 1 - quarter), sign: (k) => (k < cols / 2 ? 1 : -1) },
      ];
  const size = SIZE / 100;
  return panels.map(({ side, columns, sign }) => {
    const n = columns.length;
    const geometry = new BufferGeometry();
    for (const name of ['position', 'normal', 'color']) {
      const from = whole.getAttribute(name).array as Float32Array;
      const out = new Float32Array(rows * n * 3);
      for (let r = 0; r < rows; r++) columns.forEach((k, c) => {
        const at = (r * across + ((k + cols) % cols)) * 3;
        out.set(from.subarray(at, at + 3), (r * n + c) * 3);
      });
      geometry.setAttribute(name, new BufferAttribute(out, 3));
    }
    const uv = new Float32Array(rows * n * 2);
    for (let r = 0; r < rows; r++) columns.forEach((k, c) => {
      const distance = flat[r * across + ((k + cols) % cols)] * sign(k);
      uv[(r * n + c) * 2] = 0.5 + distance / size;
      uv[(r * n + c) * 2 + 1] = 1 - down[r] / size;
    });
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    const index = new Uint16Array((rows - 1) * (n - 1) * 6);
    let i = 0;
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < n - 1; c++) {
      const a = r * n + c;
      index.set([a, a + n, a + n + 1, a, a + n + 1, a + 1], i);
      i += 6;
    }
    geometry.setIndex(new BufferAttribute(index, 1));
    return { side, geometry };
  });
}

async function loadPieces(id: string) {
  const [pieces, response] = await Promise.all([readManifest().then((all) => all[id]), fetch(`${BASE}${id}.gown`)]);
  if (!response.ok || !pieces) throw new Error(`Model ${id} is missing`);
  const buffer = await response.arrayBuffer();
  return new Map(pieces.map((piece) => [piece.name, pieceGeometry(buffer, piece)]));
}

/** How far the skirt lags, lifts and leans. Shared by every layer of one gown. */
function motionUniforms() {
  return { uLag: { value: 0 }, uLift: { value: 0 }, uSway: { value: new Vector2() }, uTime: { value: 0 } };
}
type Motion = ReturnType<typeof motionUniforms>;

const MOTION_HEAD = `
uniform float uLag; uniform float uLift; uniform vec2 uSway; uniform float uTime; uniform float uPuff;
vec2 turnXZ(vec2 p, float a) { float s = sin(a), c = cos(a); return vec2(c * p.x + s * p.y, c * p.y - s * p.x); }
float below(float y) { float h = clamp((${WAIST} - y) / ${WAIST}, 0.0, 1.0); return h * h * (3.0 - 2.0 * h); }
`;
const MOTION_BODY = `
float fall = below(position.y);
transformed += vec3(normal) * uPuff * smoothstep(0.0, 0.5, fall);
transformed.xz = turnXZ(transformed.xz, uLag * fall);
transformed.xz *= 1.0 + uLift * fall;
transformed.y += uLift * 0.42 * fall * fall;
float around = atan(position.x, position.z);
float wave = sin(around * 5.0 - uTime * 1.7 + position.y * 4.0) + 0.6 * sin(around * 3.0 + uTime * 1.1);
transformed.xz += uSway * fall + normalize(position.xz + 1e-5) * wave * fall * (0.003 + uLift * 0.05);
`;

function addMotion(material: Material, motion: Motion, puff = 0, sheer = false) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, motion, { uPuff: { value: puff } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${MOTION_HEAD}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal.xz = turnXZ(objectNormal.xz, uLag * below(position.y));')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${MOTION_BODY}`);
    if (sheer) {
      // Net looks denser where you look along it, at the edges of the skirt.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'diffuseColor.a *= mix(0.30, 1.0, pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 1.6));\n#include <opaque_fragment>',
      );
    }
  };
  material.customProgramCacheKey = () => `motion-${sheer}`;
  return material;
}

function applyFabric(material: MeshPhysicalMaterial, fabric: FabricId, hex: string) {
  material.color.set(hex);
  const tint = new Color(hex).lerp(new Color('#ffffff'), fabric === 'velvet' ? 0.35 : 0.6);
  material.sheenColor.copy(tint);
  const look = {
    satin: { roughness: 0.34, sheen: 0.25, sheenRoughness: 0.4, clearcoat: 0.12, clearcoatRoughness: 0.45, envMapIntensity: 1.1 },
    crepe: { roughness: 0.78, sheen: 0.35, sheenRoughness: 0.7, clearcoat: 0, clearcoatRoughness: 1, envMapIntensity: 0.9 },
    velvet: { roughness: 0.95, sheen: 1, sheenRoughness: 0.32, clearcoat: 0, clearcoatRoughness: 1, envMapIntensity: 0.55 },
  }[fabric];
  Object.assign(material, look);
}

const brass = new MeshStandardMaterial({ color: '#C2A878', metalness: 1, roughness: 0.34 });
const linen = new MeshStandardMaterial({ color: '#D8C7AE', roughness: 0.95, vertexColors: true });
/** Cuts are shared: most cities wear the same garment with different work on it. */
const cuts = new Map<string, Promise<Map<string, BufferGeometry>>>();
const loadCut = (id: string) => {
  if (!cuts.has(id)) cuts.set(id, loadPieces(id).catch((error) => { cuts.delete(id); throw error; }));
  return cuts.get(id)!;
};
let formPieces: Promise<Map<string, BufferGeometry>> | undefined;
let veilPieces: Promise<Map<string, BufferGeometry>> | undefined;

/** The neck hoop, plus the pole and foot when the hem leaves them in view. */
function stand(pole: boolean, hoopToo = true) {
  const group = new Group();
  const part = (geometry: BufferGeometry, y: number) => {
    const mesh = new Mesh(geometry, brass);
    mesh.position.y = y;
    mesh.castShadow = true;
    group.add(mesh);
  };
  if (pole) {
    part(new CylinderGeometry(0.011, 0.011, 1.0, 12), 0.5);
    part(new CylinderGeometry(0.15, 0.165, 0.018, 48), 0.009);
  }
  part(new CylinderGeometry(0.0535, 0.0535, 0.012, 40), 1.563);
  if (!hoopToo) return group;
  part(new CylinderGeometry(0.006, 0.006, 0.17, 10), 1.65);
  const hoop = new Mesh(new TorusGeometry(0.094, 0.0045, 10, 64), brass);
  hoop.rotation.x = Math.PI / 2;
  hoop.position.y = 1.735;
  group.add(hoop);
  const bar = new Mesh(new CylinderGeometry(0.0035, 0.0035, 0.188, 8), brass);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 1.735;
  group.add(bar);
  return group;
}

/** Ramallah's sash of burgundy and yellow atlas silk. */
function sashTexture() {
  const element = document.createElement('canvas');
  element.width = 8;
  element.height = 64;
  const g = element.getContext('2d')!;
  g.fillStyle = '#6E1B2E';
  g.fillRect(0, 0, 8, 64);
  g.fillStyle = '#D6A93F';
  for (const y of [6, 18, 30, 42, 54]) g.fillRect(0, y, 8, 3);
  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export class GownModel {
  readonly group = new Group();
  readonly motion = motionUniforms();
  turn = 0;
  speed = 0;
  /** While a hand turns the dress, the hand sets the angle and speed only moves the cloth. */
  held = false;
  private lagSpeed = 0;
  private liftSpeed = 0;
  private swaySpeed = 0;
  private lean = 0;
  private cloth = new MeshPhysicalMaterial({ side: DoubleSide, vertexColors: true });
  private tulle?: MeshPhysicalMaterial;
  private sheer?: MeshPhysicalMaterial;
  private veil?: Mesh;

  private constructor(readonly gown: Gown) {}

  static async load(gown: Gown): Promise<GownModel> {
    const model = new GownModel(gown);
    formPieces ??= loadPieces('form').catch((error) => { formPieces = undefined; throw error; });
    if (gown.city) {
      const [cut, sleeves, neck] = await Promise.all([loadCut(CITIES[gown.city].cut), loadCut('sleeves'), formPieces]);
      await model.buildCity(gown.city, cut, sleeves, neck.get('form')!);
      return model;
    }
    const [pieces, form] = await Promise.all([loadPieces(gown.id), formPieces]);
    model.build(pieces, form.get('form')!);
    return model;
  }

  private build(pieces: Map<string, BufferGeometry>, form: BufferGeometry) {
    const { gown, motion, group } = this;
    addMotion(this.cloth, motion);
    const depth = addMotion(new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide }), motion) as MeshDepthMaterial;

    const layer = (geometry: BufferGeometry, material: Material, order = 0) => {
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      group.add(mesh);
      return mesh;
    };

    const lace = gown.trim === 'lace' ? new Map<string, Texture>([
      ['skirt', laceTexture('hem', 2048, 1024)], ['bodice', laceTexture('bodice', 1024, 512)],
    ]) : null;
    const stitched = gown.trim === 'tatreez' ? new Map<string, Texture>([
      ['skirt', tatreezTexture('skirt', gown.thread)], ['bodice', tatreezTexture('chest', gown.thread)], ['sleeve', tatreezTexture('cuff', gown.thread)],
    ]) : null;

    for (const [name, geometry] of pieces) {
      const isSleeve = name.startsWith('sleeve');
      if (isSleeve && gown.sheerSleeves) {
        const texture = laceTexture('all', 512, 1024);
        this.sheer = new MeshPhysicalMaterial({ map: texture, transparent: true, side: DoubleSide, vertexColors: true, roughness: 0.7, depthWrite: false, alphaTest: 0.04 });
        addMotion(this.sheer, motion);
        layer(geometry, this.sheer, 3);
      } else {
        const mesh = layer(geometry, this.cloth);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.customDepthMaterial = depth;
      }
      const trim = (lace ?? stitched)?.get(isSleeve ? 'sleeve' : name);
      if (trim) {
        const thread = new MeshPhysicalMaterial({
          map: trim, transparent: true, side: DoubleSide, vertexColors: true, depthWrite: false, alphaTest: 0.03,
          color: lace ? gown.thread : '#ffffff', roughness: lace && gown.thread !== '#FFFFFF' ? 0.35 : 0.7,
          metalness: lace && gown.thread !== '#FFFFFF' ? 0.75 : 0,
          bumpMap: trim, bumpScale: lace ? 5 : 1.5,
        });
        addMotion(thread, motion, name === 'skirt' ? 0.004 : 0);
        const mesh = layer(geometry, thread, 2);
        if (name !== 'skirt') {
          thread.polygonOffset = true;
          thread.polygonOffsetFactor = thread.polygonOffsetUnits = -4;
        }
        mesh.receiveShadow = true;
      }
      if (name === 'skirt' && gown.tulle) {
        this.tulle = new MeshPhysicalMaterial({ transparent: true, opacity: 0.6, side: DoubleSide, roughness: 0.9, depthWrite: false, vertexColors: true });
        addMotion(this.tulle, motion, 0.030, true);
        layer(geometry, this.tulle, 4);
      }
    }
    const neck = new Mesh(form, linen);
    neck.castShadow = neck.receiveShadow = true;
    const skirt = pieces.get('skirt')!;
    skirt.computeBoundingBox();
    group.add(neck, stand(skirt.boundingBox!.min.y > 0.1));
    this.setLook(gown.colors[0].hex, gown.fabric);
  }

  private async buildCity(id: string, cut: Map<string, BufferGeometry>, sleeves: Map<string, BufferGeometry>, form: BufferGeometry) {
    const { motion, group } = this;
    const city = CITIES[id];
    const drawn = await drawCity(id);
    const depth = addMotion(new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide }), motion) as MeshDepthMaterial;
    const silk = id === 'nablus' || id === 'quds';
    const dye = (map: Texture | null, color = '#ffffff') => addMotion(new MeshPhysicalMaterial({
      map, color, side: DoubleSide, vertexColors: true, alphaTest: map ? 0.5 : 0,
      roughness: silk ? 0.55 : 0.86, sheen: 0.25, sheenRoughness: 0.6, envMapIntensity: 0.85,
    }), motion);
    const wear = (geometry: BufferGeometry, material: Material) => {
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.customDepthMaterial = depth;
      group.add(mesh);
    };
    const front = dye(drawn.front);
    const back = dye(drawn.back);
    const arm = dye(drawn.sleeve);
    const outer = cut.get(city.cut === 'coat' ? 'coat' : 'body')!;
    outer.userData.panels ??= cutPanels(outer);
    for (const panel of outer.userData.panels as ReturnType<typeof cutPanels>) wear(panel.geometry, panel.side === 'front' ? front : back);
    for (const side of ['L', 'R']) wear(sleeves.get(city.sleeve + side)!, arm);
    if (city.cut === 'coat') {
      // A plain white dress underneath. Its sleeves show only where the coat's are short.
      const white = dye(null, '#EFE9DC');
      wear(cut.get('body')!, white);
      if (city.sleeve === 'short') for (const side of ['L', 'R']) wear(sleeves.get(`winged${side}`)!, white);
    }
    if (cut.has('under')) wear(cut.get('under')!, dye(null, '#1A1A20'));
    if (cut.has('sash')) wear(cut.get('sash')!, dye(sashTexture()));
    const neck = new Mesh(form, linen);
    neck.castShadow = neck.receiveShadow = true;
    group.add(neck, stand(city.cut === 'coat', false));
  }

  textures(): Texture[] {
    const found = new Set<Texture>();
    this.group.traverse((node) => {
      const map = node instanceof Mesh ? (node.material as MeshPhysicalMaterial).map : null;
      if (map) found.add(map);
    });
    return [...found];
  }

  /** Frees this dress's memory. Shared cuts stay for the other cities. */
  dispose() {
    this.group.traverse((node) => {
      if (!(node instanceof Mesh) || node.material === brass || node.material === linen) return;
      const material = node.material as MeshPhysicalMaterial;
      material.map?.dispose();
      material.bumpMap?.dispose();
      material.dispose();
      node.customDepthMaterial?.dispose();
      if (!this.gown.city && node !== this.veil) (node.geometry as BufferGeometry).dispose();
    });
    this.group.removeFromParent();
  }

  setLook(hex: string, fabric: FabricId) {
    if (this.gown.city) return;
    applyFabric(this.cloth, fabric, hex);
    // White lace only shows if the cloth under it is a touch deeper.
    if (this.gown.trim === 'lace') this.cloth.color.multiplyScalar(0.86);
    const pale = new Color(hex).lerp(new Color('#ffffff'), 0.25);
    this.tulle?.color.copy(pale);
    this.sheer?.color.copy(pale);
  }

  async setVeil(on: boolean) {
    if (on && !this.veil) {
      veilPieces ??= loadPieces('veil').catch((error) => { veilPieces = undefined; throw error; });
      const geometry = (await veilPieces).get('veil')!;
      const material = new MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.62, side: DoubleSide, roughness: 0.9, depthWrite: false });
      addMotion(material, this.motion, 0, true);
      this.veil = new Mesh(geometry, material);
      this.veil.frustumCulled = false;
      this.veil.renderOrder = 6;
      this.group.add(this.veil);
    }
    if (this.veil) this.veil.visible = on;
  }

  /** Advances the turn and lets the skirt catch up, as loose cloth does. */
  step(dt: number, sideways: number, calm: boolean) {
    const before = this.speed;
    if (!this.held) this.turn += this.speed * dt;
    this.speed *= Math.exp(-dt * (this.held ? 9 : 1.5));
    if (Math.abs(this.speed) < 0.002) this.speed = 0;
    const gain = (this.speed - before) / Math.max(dt, 1e-3);

    const { uLag, uLift, uSway, uTime } = this.motion;
    const spring = (value: number, target: number, velocity: number, stiffness: number, damping: number) =>
      velocity + ((target - value) * stiffness - velocity * damping) * dt;

    this.lagSpeed = spring(uLag.value, -this.speed * 0.085, this.lagSpeed, 34, 5.5) - gain * 0.004;
    uLag.value = clamp(uLag.value + this.lagSpeed * dt, 1.1);
    const lift = calm ? 0 : Math.min(0.34, this.speed * this.speed * 0.0075);
    this.liftSpeed = spring(uLift.value, lift, this.liftSpeed, 22, 5);
    uLift.value = clamp(uLift.value + this.liftSpeed * dt, 0.4);
    this.swaySpeed = spring(this.lean, calm ? 0 : clamp(-sideways * 0.16, 0.2), this.swaySpeed, 40, 5);
    this.lean = clamp(this.lean + this.swaySpeed * dt, 0.24);
    // Sway happens in the room, so undo the gown's own turn.
    uSway.value.set(Math.cos(this.turn) * this.lean, Math.sin(this.turn) * this.lean);
    if (!calm) uTime.value += dt;
    this.group.rotation.y = this.turn;
  }
}

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
