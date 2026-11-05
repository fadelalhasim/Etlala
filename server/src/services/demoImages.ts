import { COLORS, type ColorKey } from '../engine/data.ts';

/**
 * Flat garment drawings for the demo catalog, so the app can be tried before
 * real product photos exist. Removing the demo data removes all use of these.
 */

const SHAPES: Record<string, { body: string; details?: string }> = {
  dress: {
    body: 'M118 38C126 46 134 52 150 52S174 46 182 38L196 46 184 118C182 132 184 140 190 150L238 322C190 338 110 338 62 322L110 150C116 140 118 132 116 118L104 46Z',
    details: 'M110 150C136 160 164 160 190 150M132 158 112 326M168 158 188 326M150 160V332',
  },
  maxi: {
    body: 'M120 30C128 38 136 42 150 42S172 38 180 30L194 38 184 112C182 124 184 130 188 138L222 340C176 352 124 352 78 340L112 138C116 130 118 124 116 112L106 38Z',
    details: 'M112 138C136 148 164 148 188 138M136 146 118 346M164 146 182 346',
  },
  abaya: {
    body: 'M120 30C132 42 168 42 180 30L216 48 266 176 240 190 206 112 216 338C172 352 128 352 84 338L94 112 60 190 34 176 84 48Z',
    details: 'M150 40V346M133 38 150 96 167 38M206 112 200 180M94 112 100 180',
  },
  top: {
    body: 'M118 64C130 78 170 78 182 64L228 86 256 176 224 188 204 134 208 280H92L96 134 76 188 44 176 72 86Z',
    details: 'M96 134C104 150 104 170 100 190M204 134C196 150 196 170 200 190M118 280 122 240M182 280 178 240',
  },
  shirt: {
    body: 'M120 60 150 78 180 60 228 84 258 196 226 206 204 136 208 296H92L96 136 74 206 42 196 72 84Z',
    details: 'M120 60 136 96 150 78 164 96 180 60M150 78V296M144 112h12M144 150h12M144 188h12M144 226h12M144 264h12',
  },
  trousers: {
    body: 'M102 44H198L214 334H164L150 134 136 334H86Z',
    details: 'M102 62H198M150 62V134M112 62 116 96M188 62 184 96',
  },
  wide: {
    body: 'M108 44H192L232 334H166L150 136 134 334H68Z',
    details: 'M108 62H192M150 62V136M120 62 98 330M180 62 202 330',
  },
  skirt: {
    body: 'M112 62H188L238 312C190 328 110 328 62 312Z',
    details: 'M112 80H188M130 80 108 318M170 80 192 318M150 80V322',
  },
  blazer: {
    body: 'M116 52 150 66 184 52 232 76 260 214 228 224 206 138 210 306H90L94 138 72 224 40 214 68 76Z',
    details: 'M116 52 150 200 184 52M150 200V306M116 52 100 112 128 124M184 52 200 112 172 124M112 240h34M154 240h34',
  },
  coat: {
    body: 'M116 42 150 58 184 42 230 66 260 226 228 236 208 140 216 342H84L92 140 72 236 40 226 70 66Z',
    details: 'M116 42 150 150 184 42M150 150V342M102 250h34M164 250h34',
  },
  thobe: {
    body: 'M126 28 150 40 174 28 222 50 262 180 234 190 204 112 212 342H88L96 112 66 190 38 180 78 50Z',
    details: 'M126 28 150 58 174 28M150 40V140M144 72h12M144 96h12M144 120h12',
  },
  heel: {
    body: 'M52 232C92 232 134 196 152 164 158 154 170 156 174 168 182 192 214 222 254 228 268 230 268 258 254 258H154C142 258 138 244 124 244L88 248 82 296H66L62 250C50 250 44 234 52 232Z',
    details: 'M152 164C148 196 134 224 124 244',
  },
  loafer: {
    body: 'M44 208C60 188 100 196 124 172 150 196 200 222 252 226 268 228 270 262 254 262H62C46 262 40 226 44 208Z',
    details: 'M124 172C118 190 110 206 92 222M40 244H266M150 196 196 218',
  },
  bag: {
    body: 'M66 136H234L250 300C250 310 244 316 234 316H66C56 316 50 310 50 300Z',
    details: 'M104 136C104 54 196 54 196 136M66 176H234M138 176v28h24v-28',
  },
  necklace: {
    body: 'M150 244C168 244 180 258 180 272S168 306 150 318C132 306 120 286 120 272S132 244 150 244Z',
    details: 'M60 60C64 150 110 226 150 244 190 226 236 150 240 60',
  },
  watch: {
    body: 'M124 40H176L182 120A62 62 0 0 1 182 240L176 320H124L118 240A62 62 0 0 1 118 120Z',
    details: 'M150 140V180L176 196M150 118A62 62 0 1 1 149 118',
  },
  belt: {
    body: 'M30 150H232C246 150 256 160 256 180S246 210 232 210H30C22 210 22 150 30 150Z',
    details: 'M196 142H262V218H196ZM60 180H70M90 180H100M120 180H130M150 180H160',
  },
  scarf: {
    body: 'M150 34C206 34 244 84 244 142 244 196 216 226 190 246L216 330H84L110 246C84 226 56 196 56 142 56 84 94 34 150 34Z',
    details: 'M100 92C118 150 182 150 200 92M110 246C136 262 164 262 190 246M122 262 104 330M178 262 196 330',
  },
};

const SHAPE_FOR: Record<string, string> = {
  dress: 'dress', maxi: 'maxi', abaya: 'abaya', top: 'top', shirt: 'shirt', trousers: 'trousers',
  wide: 'wide', skirt: 'skirt', blazer: 'blazer', coat: 'coat', thobe: 'thobe', heel: 'heel',
  loafer: 'loafer', bag: 'bag', necklace: 'necklace', watch: 'watch', belt: 'belt', scarf: 'scarf',
};

export function demoImageSvg(shape: string, color: string): string | null {
  const key = SHAPE_FOR[shape];
  const info = COLORS[color as ColorKey];
  if (!key || !info) return null;
  const { body, details } = SHAPES[key];
  const dark = ['black', 'navy', 'brown', 'burgundy', 'purple', 'green', 'teal', 'blue', 'olive'].includes(color);
  const line = dark ? 'rgba(255,255,255,.22)' : 'rgba(40,28,20,.22)';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 360" width="600" height="720">
<defs><linearGradient id="s" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient></defs>
<rect width="300" height="360" fill="#F4EFE7"/>
<path d="${body}" fill="${info.hex}" stroke="rgba(40,28,20,.28)" stroke-width="1.5" stroke-linejoin="round"/>
<path d="${body}" fill="url(#s)"/>
${details ? `<path d="${details}" fill="none" stroke="${line}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
</svg>`;
}
