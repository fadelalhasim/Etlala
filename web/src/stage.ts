import {
  CanvasTexture, Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Raycaster, Scene, ShadowMaterial, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { COLLECTIONS, type FabricId, type Gown } from './data';
import type { Drape } from './drape';
import { GownModel } from './gown';

interface Place { gown: Gown; holder: Group; model?: GownModel; request?: Promise<GownModel>; broken?: boolean }

interface Events {
  focus: (index: number) => void;
  open: (index: number) => void;
  /** A hand took the train or veil, so it is no longer held up by the button. */
  grabbed: () => void;
  /** The visitor turned the gown by hand. */
  turned: () => void;
  failed: (gown: Gown) => void;
}

/** The same rule style.css uses to put the panel under the gown instead of beside it. */
export const PHONE = '(max-width: 760px) and (max-aspect-ratio: 13/10), (max-aspect-ratio: 85/100)';
const RADIUS = 5.6;
const STEP = 0.39;
/** Gowns kept ready on each side of the one in view. */
const KEEP = 3;
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** The room. Gowns stand on an arc and the visitor slides along it. */
export class Stage {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(26, 1, 0.1, 40);
  private fog: Fog;
  private key = new DirectionalLight('#fff6e8', 1.75);
  private places: Place[];
  private at = 0;
  private target = 0;
  private velocity = 0;
  private openness = 0;
  private opened = false;
  /** Height of the panel that covers the lower part of a phone screen. */
  panel = 0;
  private focused = -1;
  private fetching = false;
  private dressing = 0;
  private wall = new Color();
  private direction = -1;
  private last = 0;
  private slow = 0;
  private ratio: number;
  private phone = matchMedia(PHONE);
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private canvas: HTMLCanvasElement, gowns: Gown[], private events: Events) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.ratio = Math.min(devicePixelRatio, 1.75);
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.8;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    const room = new PMREMGenerator(this.renderer);
    this.scene.environment = room.fromScene(new RoomEnvironment(), 0.05).texture;
    this.scene.environmentIntensity = 0.62;
    room.dispose();
    this.fog = new Fog('#ffffff', 9, 17);
    this.scene.fog = this.fog;

    this.key.position.set(-2.8, 4.6, 3.6);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    Object.assign(this.key.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.0, near: 1, far: 12 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.radius = 7;
    this.key.shadow.intensity = 0.62;
    const rim = new DirectionalLight('#dfe8ff', 1.1);
    rim.position.set(3.4, 3.0, -3.2);
    this.scene.add(this.key, this.key.target, rim, new HemisphereLight('#ffffff', '#b9a894', 0.45));

    const floor = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: 0.26, color: '#1b2a24' }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const blob = blobTexture();
    this.places = gowns.map((gown) => {
      const holder = new Group();
      const contact = new Mesh(new PlaneGeometry(2.3, 2.3), new MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.5, color: '#1b2a24' }));
      contact.rotation.x = -Math.PI / 2;
      contact.position.y = 0.002;
      holder.add(contact);
      this.scene.add(holder);
      return { gown, holder };
    });

    this.bindPointer();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    this.renderer.setAnimationLoop((time) => this.frame(time));
  }

  // Loading ------------------------------------------------------------------
  load(index: number): Promise<GownModel> {
    const place = this.places[index];
    place.request ??= GownModel.load(place.gown).then(async (model) => {
      await this.warm(model);
      place.model = model;
      // Everyone starts slightly turned, which shows the shape better than straight on.
      model.turn = 0.42;
      place.holder.add(model.group);
      return model;
    }, (error) => {
      console.error(error);
      place.request = undefined;
      this.events.failed(place.gown);
      throw error;
    });
    return place.request;
  }

  /** Sends textures and shaders to the graphics card one at a time, so no frame is dropped for them. */
  private async warm(model: GownModel) {
    const pause = () => new Promise((resolve) => setTimeout(resolve, 40));
    for (const texture of model.textures()) {
      this.renderer.initTexture(texture);
      await pause();
    }
    await this.renderer.compileAsync(model.group, this.camera, this.scene).catch(() => {});
  }

  async loadAll(first: number) {
    await this.load(first);
    void this.keepNearby();
  }

  /** Holds only the gowns around the visitor, so phones never run out of memory. */
  private async keepNearby() {
    if (this.fetching) return;
    this.fetching = true;
    try {
      for (;;) {
        const here = this.index;
        const next = this.places.map((_, i) => i)
          .filter((i) => Math.abs(i - here) <= KEEP && !this.places[i].request && !this.places[i].broken)
          .sort((a, b) => Math.abs(a - here) - Math.abs(b - here))[0];
        this.places.forEach((place, i) => {
          if (Math.abs(i - here) <= KEEP + 2 || !place.model) return;
          place.model.dispose();
          place.model = place.request = undefined;
        });
        if (next === undefined) return;
        // Neighbours wait until the visitor has stopped moving.
        while (next !== this.index && Math.abs(this.at - this.target) > 0.01) await new Promise((resolve) => setTimeout(resolve, 120));
        if (this.index !== here) continue;
        await this.load(next).catch(() => { this.places[next].broken = true; });
      }
    } finally {
      this.fetching = false;
    }
  }

  // Controls -----------------------------------------------------------------
  get index() {
    return Math.max(0, Math.min(this.places.length - 1, Math.round(this.target)));
  }

  setDirection(rtl: boolean) {
    this.direction = rtl ? -1 : 1;
  }

  go(index: number, instant = false) {
    if (index !== this.index) this.layDown();
    this.target = Math.max(0, Math.min(this.places.length - 1, index));
    this.velocity = 0;
    if (instant || this.calm) this.at = this.target;
  }

  setOpen(open: boolean) {
    this.opened = open;
    if (open) this.target = this.index;
    else this.layDown();
  }

  private layDown() {
    for (const drape of this.places[this.index].model?.loose ?? []) drape.drop();
  }

  /** Raises or lowers the train or veil without a hand on it. */
  raise(part: 'train' | 'veil', on: boolean) {
    const model = this.places[this.index].model;
    (part === 'train' ? model?.train : model?.veilCloth)?.raise(on);
    // Both hang behind the gown, so it turns to show them.
    if (on) model?.showSide(2.1);
  }

  /** The loose cloth under the pointer, if it is the nearest thing there. */
  private clothAt(clientX: number, clientY: number, reach: number) {
    const place = this.places[this.index];
    if (!this.opened || !place.model) return null;
    const box = this.canvas.getBoundingClientRect();
    const point = new Vector3();
    const seen: { drape: Drape; index: number; x: number; y: number; far: number; depth: number }[] = [];
    for (const drape of place.model.loose) {
      const { points, free } = drape;
      for (let i = 0; i < free.length; i++) {
        point.set(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
        place.holder.localToWorld(point);
        const far = point.distanceTo(this.camera.position);
        point.project(this.camera);
        const x = ((point.x + 1) / 2) * box.width + box.left - clientX;
        const y = ((1 - point.y) / 2) * box.height + box.top - clientY;
        if (Math.hypot(x, y) < reach + 12) seen.push({ drape, index: i, x, y, far, depth: point.z });
      }
    }
    // The nearest liftable point wins, unless other cloth covers that very spot.
    return seen
      .filter((spot) => spot.drape.free[spot.index] > 0.3 && Math.hypot(spot.x, spot.y) < reach)
      .sort((one, two) => Math.hypot(one.x, one.y) - Math.hypot(two.x, two.y))
      .find((spot) => !seen.some((other) => spot.far - other.far > 0.14 && Math.hypot(other.x - spot.x, other.y - spot.y) < 11)) ?? null;
  }

  /** Where the pointer is in the room, at the depth of the cloth it holds. */
  private handAt(clientX: number, clientY: number, depth: number) {
    const box = this.canvas.getBoundingClientRect();
    const point = new Vector3(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2, depth).unproject(this.camera);
    return this.places[this.index].holder.worldToLocal(point);
  }

  async dress(hex: string, fabric: FabricId, veil: boolean) {
    const turn = ++this.dressing;
    const model = await this.load(this.index);
    model.setLook(hex, fabric);
    if (!veil) model.setVeil(false);
    // Without a veil this waits for the opening move to end, then gets one ready.
    if (!veil) await new Promise((resolve) => setTimeout(resolve, 900));
    // A later choice, or another gown, makes this one out of date.
    if (turn !== this.dressing) return;
    await model.prepareVeil();
    await this.renderer.compileAsync(model.group, this.camera, this.scene).catch(() => {});
    if (veil && turn === this.dressing) model.setVeil(true);
  }

  // Pointer --------------------------------------------------------------------
  private bindPointer() {
    const { canvas } = this;
    let id: number | null = null;
    let x = 0;
    let startX = 0;
    let startY = 0;
    let when = 0;
    let cloth: ReturnType<Stage['clothAt']> = null;
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      id = event.pointerId;
      cloth = this.clothAt(event.clientX, event.clientY, event.pointerType === 'touch' ? 30 : 20);
      if (cloth) {
        cloth.drape.grab(cloth.index);
        this.events.grabbed();
      }
      canvas.setPointerCapture(id);
      x = startX = event.clientX;
      startY = event.clientY;
      when = event.timeStamp;
      this.velocity = 0;
      canvas.dataset.grabbing = '';
    });
    canvas.addEventListener('pointermove', (event) => {
      if (id === null && this.opened && event.pointerType === 'mouse') {
        canvas.toggleAttribute('data-cloth', !!this.clothAt(event.clientX, event.clientY, 20));
      }
      if (event.pointerId !== id) return;
      if (cloth) {
        const hand = this.handAt(event.clientX, event.clientY, cloth.depth);
        cloth.drape.moveHand(hand.x, hand.y, hand.z);
        return;
      }
      const dx = event.clientX - x;
      const dt = Math.max(4, event.timeStamp - when) / 1000;
      x = event.clientX;
      when = event.timeStamp;
      if (this.opened) {
        const model = this.places[this.index].model;
        if (model) {
          model.held = true;
          if (Math.abs(x - startX) > 24) this.events.turned();
          model.turn += dx * 0.009;
          const speed = (dx * 0.009) / dt;
          model.speed = model.speed * 0.6 + Math.max(-14, Math.min(14, speed)) * 0.4;
        }
      } else {
        const moved = (-dx * this.direction) / (canvas.clientWidth * 0.30);
        this.target = Math.max(-0.35, Math.min(this.places.length - 0.65, this.target + moved));
        this.velocity = moved / dt;
      }
    });
    const release = (event: PointerEvent) => {
      if (event.pointerId !== id) return;
      id = null;
      delete canvas.dataset.grabbing;
      if (cloth) {
        cloth.drape.drop();
        cloth = null;
        return;
      }
      // Holding still before letting go means stop, not spin.
      const model = this.places[this.index].model;
      if (this.opened && model) {
        model.held = false;
        if (event.timeStamp - when > 90) model.speed = 0;
      }
      const still = Math.hypot(event.clientX - startX, event.clientY - startY) < 7;
      if (event.type === 'pointerup' && still && !this.opened) return this.pick(event);
      if (!this.opened) this.target = Math.max(0, Math.min(this.places.length - 1, Math.round(this.target + Math.max(-1.2, Math.min(1.2, this.velocity * 0.18)))));
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);

    let wheel = 0;
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      if (this.opened) return;
      wheel += event.deltaY + event.deltaX * -this.direction * -1;
      if (Math.abs(wheel) < 60) return;
      this.go(this.index + Math.sign(wheel));
      wheel = 0;
    }, { passive: false });
  }

  private pick(event: PointerEvent) {
    const box = this.canvas.getBoundingClientRect();
    const point = new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    const ray = new Raycaster();
    ray.setFromCamera(point, this.camera);
    let best = -1;
    let nearest = 0.62;
    this.places.forEach((place, index) => {
      if (!place.holder.visible) return;
      const distance = ray.ray.distanceToPoint(new Vector3(place.holder.position.x, 0.8, place.holder.position.z));
      if (distance < nearest) {
        nearest = distance;
        best = index;
      }
    });
    if (best < 0) this.go(this.index);
    else if (best === this.index) this.events.open(best);
    else this.go(best);
  }

  // Drawing ----------------------------------------------------------------------
  private resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private frame(time: number) {
    const raw = (time - this.last) / 1000;
    this.last = time;
    const dt = Math.min(0.04, Math.max(0.001, raw));
    this.adapt(raw);

    const before = this.at;
    this.at += (this.target - this.at) * (this.calm ? 1 : ease(6.5, dt));
    const travel = (this.at - before) / dt;
    this.openness += ((this.opened ? 1 : 0) - this.openness) * (this.calm ? 1 : ease(5, dt));
    const index = this.index;
    if (index !== this.focused) {
      this.focused = index;
      this.events.focus(index);
      this.places[index].broken = false;
      void this.keepNearby();
    }

    // Wall color flows from one collection to the next.
    const wallOf = (i: number) => COLLECTIONS.find((c) => c.id === this.places[Math.max(0, Math.min(this.places.length - 1, i))].gown.collection)!.wall;
    const base = Math.floor(this.at);
    const blend = smooth(Math.max(0, Math.min(1, this.at - base)));
    this.wall.set(wallOf(base)).lerp(new Color(wallOf(base + 1)), blend);
    this.fog.color.copy(this.wall);
    document.documentElement.style.setProperty('--wall', `#${this.wall.getHexString()}`);

    const portrait = this.phone.matches;
    const spread = STEP * (1 + this.openness * 3) * (portrait ? 1.1 : 1);
    this.places.forEach((place, i) => {
      const d = i - this.at;
      // Gowns already seen leave the view entirely. Faded to the wall's color they would still cover the name.
      const angle = d * spread * (1 + Math.min(1, Math.max(0, -d)) * 1.5) * this.direction;
      place.holder.position.set(Math.sin(angle) * RADIUS, 0, (Math.cos(angle) - 1) * RADIUS * 0.9);
      place.holder.visible = d > -1.3 && Math.abs(d) < (this.opened ? 1.6 : 3.2);
      if (place.model && place.holder.visible) {
        place.holder.rotation.y = angle * 0.6;
        place.model.step(dt, travel * this.direction * -STEP * 2.2, this.calm, Math.abs(d) < 1.2);
      }
    });

    // Fit the gown to the window, then step closer when it is opened.
    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    const tall = portrait ? 2.75 : 2.28;
    const wide = portrait ? 1.75 : 2.9;
    const covered = portrait ? Math.max(0.235, (this.panel + 66) / (2 * this.canvas.clientHeight) - 0.03) : 0;
    // Short and square screens step back and look up a little, so the name above the gown stays readable.
    const short = portrait ? Math.max(0, Math.min(1, Math.max((800 - this.canvas.clientHeight) / 200, (this.camera.aspect - 0.6) / 0.25))) * (1 - this.openness) : 0;
    const distance = Math.max(tall / (2 * tan), wide / (2 * tan * this.camera.aspect)) * (1 + this.openness * (portrait ? 0.5 + (covered - 0.235) * 4 : this.places[this.index].gown.train ? 0.12 : -0.03)) * (1 + short * 0.34);
    const height = portrait ? 0.86 : 0.93;
    this.camera.position.set(0, height + 0.22, distance);
    this.camera.lookAt(0, height, 0);
    this.fog.near = distance + 0.9;
    this.fog.far = distance + 6.5;

    const { clientWidth: w, clientHeight: h } = this.canvas;
    const aside = portrait ? 0 : -this.direction * 0.16 * this.openness;
    const raise = portrait ? covered * this.openness - short * 0.06 : this.places[this.index].gown.train ? 0.035 * this.openness : 0;
    this.camera.setViewOffset(w, h, aside * w, raise * h, w, h);
    this.renderer.render(this.scene, this.camera);
  }

  /** Lowers resolution on slow graphics rather than dropping frames. */
  private adapt(seconds: number) {
    if (seconds > 0.2) return;
    this.slow = seconds > 0.030 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow > 50 && this.ratio > 0.8) {
      this.ratio = Math.max(0.8, this.ratio * 0.8);
      this.slow = 0;
      this.resize();
    }
  }
}

const smooth = (t: number) => t * t * (3 - 2 * t);

function blobTexture() {
  const element = document.createElement('canvas');
  element.width = element.height = 256;
  const g = element.getContext('2d')!;
  const fade = g.createRadialGradient(128, 128, 10, 128, 128, 126);
  fade.addColorStop(0, 'rgba(255,255,255,.9)');
  fade.addColorStop(0.45, 'rgba(255,255,255,.55)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 256, 256);
  return new CanvasTexture(element);
}
