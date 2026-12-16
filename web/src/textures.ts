import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, SRGBColorSpace } from 'three';

/** Small seeded generator, so the lace is the same on every visit. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function canvas(width: number, height: number) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return [element, element.getContext('2d')!] as const;
}

function flower(g: CanvasRenderingContext2D, x: number, y: number, size: number, turn: number) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  // Clear a thin halo first, so neighbouring flowers never merge into a blot.
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.arc(0, 0, size * 1.12, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 5; i++) {
    g.rotate((Math.PI * 2) / 5);
    g.globalAlpha = 0.6;
    g.beginPath();
    g.ellipse(0, -size * 0.6, size * 0.25, size * 0.42, 0, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    g.stroke();
  }
  g.beginPath();
  g.arc(0, 0, size * 0.17, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function vine(g: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number, random: () => number) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(size * 0.5, -size * 0.5, size, size * 0.4, size * 1.5, -size * 0.15);
  g.stroke();
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    const side = i % 2 ? 1 : -1;
    g.save();
    g.translate(size * 1.5 * t, side * size * 0.04);
    g.rotate(side * (0.8 + random() * 0.4));
    g.beginPath();
    g.ellipse(size * 0.16, 0, size * 0.17, size * 0.07, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.restore();
}

export type LacePlacement = 'hem' | 'bodice' | 'all';

/** Floral lace drawn as thread on nothing. Density follows where a dressmaker would place it. */
export function laceTexture(placement: LacePlacement, width: number, height: number) {
  const [element, g] = canvas(width, height);
  const random = seeded(placement === 'hem' ? 71 : placement === 'bodice' ? 23 : 47);
  g.fillStyle = g.strokeStyle = '#fff';
  const unit = height / (placement === 'hem' ? 15 : 8);

  const density = (v: number) =>
    placement === 'hem' ? Math.max(0, (v - 0.42) / 0.58) ** 1.3 : placement === 'bodice' ? 1 - v * 0.72 : 1;

  if (placement !== 'hem') {
    // Fine net between the flowers.
    g.lineWidth = 1;
    if (placement === 'all') {
      g.globalAlpha = 0.22;
      g.fillRect(0, 0, width, height);
    }
    g.globalAlpha = placement === 'all' ? 0.5 : 0.16;
    for (let i = -height; i < width; i += 9) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + height, height);
      g.moveTo(i + height, 0);
      g.lineTo(i, height);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  const count = Math.round((width * height) / (unit * unit) * 5);
  const placed: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    const v = random();
    const x = random() * width;
    if (random() > density(v)) continue;
    const size = unit * (0.34 + random() * 0.42) * (placement === 'hem' ? 0.7 + v * 0.6 : 1);
    const angle = random() * Math.PI * 2;
    const crowded = placed.some(([px, py, other]) => {
      const dx = Math.abs(px - x);
      return Math.hypot(Math.min(dx, width - dx), py - v * height) < (size + other) * 0.62;
    });
    if (crowded) continue;
    placed.push([x, v * height, size]);
    g.lineWidth = Math.max(1.5, size * 0.07);
    for (const shift of [-width, 0, width]) {
      const seed = seeded(i + 5);
      if (i % 3 === 0) vine(g, x + shift, v * height, size, angle, seed);
      else flower(g, x + shift, v * height, size * 0.62, angle);
    }
  }
  if (placement === 'hem') {
    // Scalloped edge.
    const scallops = Math.round(width / (unit * 0.8));
    for (let i = 0; i < scallops; i++) {
      const x = ((i + 0.5) / scallops) * width;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, height - unit * 0.42, (width / scallops) * 0.5, 0, Math.PI);
      g.stroke();
      flower(g, x, height - unit * 0.5, unit * 0.3, i);
    }
  }
  return finish(element);
}

function finish(element: HTMLCanvasElement, crisp = false) {
  const texture = new CanvasTexture(element);
  texture.wrapS = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = crisp ? NearestFilter : LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

/** Half of each motif, as stitches. The other half is its mirror, as in real cross-stitch. */
const STAR = ['0000010', '0000121', '1001211', '1211111', '0121122', '0012222', '0111223', '1112234'];
const CYPRESS = ['0001', '0011', '0012', '0112', '0122', '0012', '1122', '1223', '0122', '1223', '1233', '0001', '0011'];

const mirrorRow = (row: string) => row + row.slice(0, -1).split('').reverse().join('');
const starRows = () => {
  const top = STAR.map(mirrorRow);
  return [...top, ...top.slice(0, -1).reverse()];
};

export type TatreezPlacement = 'skirt' | 'chest' | 'cuff';

/** Palestinian cross-stitch: eight-point stars and cypress trees, placed as on a thobe. */
export function tatreezTexture(placement: TatreezPlacement, thread: string) {
  const size = { skirt: [416, 168], chest: [240, 96], cuff: [78, 96] }[placement];
  const [grid, g] = canvas(size[0], size[1]);
  const palette: Record<string, string> = { 1: thread, 2: '#E0812C', 3: '#2E7D57', 4: '#F3E3BC' };
  const stitch = (x: number, y: number, key: string) => {
    if (key === '0') return;
    g.fillStyle = palette[key];
    g.fillRect(((x % size[0]) + size[0]) % size[0], y, 1, 1);
  };
  const motif = (rows: string[], x: number, y: number) =>
    rows.forEach((row, j) => [...row].forEach((key, i) => stitch(x + i, y + j, key)));
  const border = (y: number, from = 0, to = size[0]) => {
    for (let x = from; x < to; x++) {
      stitch(x, y, '1');
      stitch(x, y + 5, '1');
      const k = x % 4;
      stitch(x, y + 1 + (k < 3 ? k : 1), k === 1 ? '4' : '2');
    }
  };
  const star = starRows();
  const cypress = CYPRESS.map(mirrorRow);
  const band = (y: number) => {
    border(y);
    for (let x = 0; x < size[0]; x += 26) {
      motif(star, x + 1, y + 8);
      motif(cypress, x + 17, y + 9);
    }
    border(y + 26);
  };

  if (placement === 'skirt') {
    band(size[1] - 34);
    // Vertical panels down the front and both sides.
    for (const centre of [0.5, 0.25, 0.75, 0]) {
      const x = Math.round(size[0] * centre);
      const top = centre === 0.5 ? 12 : 44;
      for (let y = top; y < size[1] - 52; y += 18) motif(star, x - 6, y);
      for (let y = top - 4; y < size[1] - 36; y++) {
        for (const side of [-10, 10]) {
          stitch(x + side, y, '1');
          stitch(x + side + Math.sign(side) * (1 + (y % 3)), y, y % 3 === 1 ? '2' : '1');
        }
      }
    }
  } else if (placement === 'chest') {
    // The qabbeh, the square chest panel.
    const mid = size[0] / 2;
    const half = 34;
    border(14, mid - half, mid + half);
    border(74, mid - half, mid + half);
    for (let y = 14; y < 80; y++) {
      for (const side of [-half, half - 1]) {
        stitch(mid + side, y, '1');
        stitch(mid + side + (side < 0 ? 2 : -2), y, y % 2 ? '2' : '1');
      }
    }
    for (let y = 24; y < 66; y += 17) for (let x = -2; x < 2; x++) motif(star, mid + x * 16 + 2, y);
  } else {
    band(size[1] - 33);
    for (let x = 0; x < size[0]; x += 26) for (let y = 8; y < 60; y += 18) motif(star, x + 6, y);
  }

  // Draw each stitch as a small cross so it reads as thread up close.
  const scale = 8;
  const [element, out] = canvas(size[0] * scale, size[1] * scale);
  const pixels = g.getImageData(0, 0, size[0], size[1]).data;
  out.lineWidth = 3.1;
  out.lineCap = 'round';
  for (let y = 0; y < size[1]; y++) {
    for (let x = 0; x < size[0]; x++) {
      const at = (y * size[0] + x) * 4;
      if (!pixels[at + 3]) continue;
      out.strokeStyle = `rgb(${pixels[at]},${pixels[at + 1]},${pixels[at + 2]})`;
      const px = x * scale;
      const py = y * scale;
      out.beginPath();
      out.moveTo(px + 1.5, py + 1.5);
      out.lineTo(px + scale - 1.5, py + scale - 1.5);
      out.moveTo(px + scale - 1.5, py + 1.5);
      out.lineTo(px + 1.5, py + scale - 1.5);
      out.stroke();
    }
  }
  return finish(element);
}
