import { View } from 'react-native';
import { brand, colors } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { T } from './ui';

/** Temporary wordmark. Swap this component's content for the real logo image. */
export function Logo() {
  const { lang } = useI18n();
  return (
    <View accessibilityRole="header">
      <T variant="title" style={{ color: colors.accent }}>{brand.name[lang]}</T>
    </View>
  );
}
