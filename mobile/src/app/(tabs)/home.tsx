import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LookCard } from '@/components/LookCard';
import { Logo } from '@/components/Logo';
import { Button, Screen, T, styles as ui } from '@/components/ui';
import { api, type Look } from '@/lib/api';
import { colors, radius, space } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

export default function Home() {
  const { t } = useI18n();
  const { user, refresh } = useSession();
  const [looks, setLooks] = useState<Look[]>([]);

  useFocusEffect(useCallback(() => {
    void api<{ looks: Look[] }>('/v1/looks').then((result) => setLooks(result.looks), () => {});
    void refresh().catch(() => {});
  }, [refresh]));

  return (
    <Screen>
      <View style={styles.top}>
        <Logo />
        <Pressable
          accessibilityRole="button" accessibilityLabel={`${t('balance')}: ${user?.credits ?? 0}`}
          onPress={() => router.push('/credits')}
          style={({ pressed }) => [styles.balance, pressed && ui.pressed]}
        >
          <T variant="label" style={{ color: colors.accent }}>{user?.credits ?? 0}</T>
          <T variant="small">{t('balance')}</T>
        </Pressable>
      </View>

      <T variant="small">{user?.name ? t('hello', { name: user.name }) : t('helloPlain')}</T>

      <View style={styles.hero}>
        <T variant="title" style={styles.onInk}>{t('homeCta')}</T>
        <T style={styles.heroBody}>{t('homeCtaBody')}</T>
        <Button title={t('newLook')} icon="plus" kind="secondary" onPress={() => router.push('/new-look')} />
      </View>

      {looks.length > 0 && (
        <View style={ui.stack}>
          <View style={ui.row}>
            <T variant="heading" style={ui.flex}>{t('recent')}</T>
            {looks.length > 3 && <Button title={t('seeAll')} kind="ghost" onPress={() => router.push('/looks')} />}
          </View>
          {looks.slice(0, 3).map((look) => <LookCard key={look.id} look={look} />)}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.sm },
  balance: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.accentSoft },
  hero: { backgroundColor: colors.ink, borderRadius: radius.lg, padding: space.lg, gap: space.sm, marginTop: space.md, marginBottom: space.lg },
  onInk: { color: colors.onInk },
  heroBody: { color: '#D9D0C5', marginBottom: space.sm },
});
