import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Look } from '@/lib/api';
import { colors, radius, space } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { useMoney } from '@/lib/session';
import { T, styles as ui } from './ui';

export function LookCard({ look }: { look: Look }) {
  const { pick } = useI18n();
  const money = useMoney();
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={pick(look.occasion.name)}
      onPress={() => router.push(`/look/${look.id}`)}
      style={({ pressed }) => [ui.card, pressed && ui.pressed]}
    >
      <View style={styles.images}>
        {look.items.slice(0, 4).map((item) => (
          <Image key={item.slot} source={item.image} style={styles.image} contentFit="cover" accessibilityIgnoresInvertColors />
        ))}
      </View>
      <View style={[ui.row, styles.meta]}>
        <T variant="label" style={ui.flex}>{pick(look.occasion.name)}</T>
        {look.saved && <Feather name="bookmark" size={16} color={colors.accent} />}
        <T variant="small">{money(look.totalMinor, look.currency)}</T>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  images: { flexDirection: 'row', gap: space.xs },
  image: { flex: 1, aspectRatio: 0.8, borderRadius: radius.sm, backgroundColor: colors.sand },
  meta: { marginTop: space.sm },
});
