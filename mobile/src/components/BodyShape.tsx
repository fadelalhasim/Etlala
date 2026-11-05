import Svg, { Path } from 'react-native-svg';
import { colors } from '@/lib/brand';

/** Half-widths at the shoulder, waist and hip, in a 64 x 88 drawing. */
const SHAPES: Record<string, [number, number, number]> = {
  hourglass: [20, 11, 20],
  pear: [14, 12, 24],
  apple: [18, 22, 17],
  rectangle: [18, 16, 18],
  inverted_triangle: [25, 15, 13],
  triangle: [14, 15, 23],
  oval: [18, 24, 18],
  athletic: [26, 14, 16],
};

/** A simple abstract torso, enough to compare proportions at a glance. */
export function BodyShape({ shape, size = 48 }: { shape: string; size?: number }) {
  const [s, w, h] = SHAPES[shape] ?? SHAPES.rectangle;
  const c = 32;
  const d = [
    `M${c - s} 8`, `L${c + s} 8`,
    `C${c + s} 24 ${c + w} 28 ${c + w} 42`,
    `C${c + w} 52 ${c + h} 56 ${c + h} 66`,
    `L${c + h - 3} 82`, `L${c - h + 3} 82`, `L${c - h} 66`,
    `C${c - h} 56 ${c - w} 52 ${c - w} 42`,
    `C${c - w} 28 ${c - s} 24 ${c - s} 8`, 'Z',
  ].join(' ');
  return (
    <Svg width={size} height={size * 1.375} viewBox="0 0 64 88" aria-hidden>
      <Path d={d} fill={colors.sand} stroke={colors.ink} strokeWidth={1.5} strokeLinejoin="round" />
    </Svg>
  );
}
