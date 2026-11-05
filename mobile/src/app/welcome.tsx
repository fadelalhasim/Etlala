import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Logo } from '@/components/Logo';
import { Button, Chip, Notice, Screen, T, styles as ui } from '@/components/ui';
import { colors, space } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

/** Three stacked swatches stand in for imagery until the real brand assets arrive. */
function Palette() {
  const tones = [colors.accent, colors.gold, colors.sand, colors.ink];
  return (
    <View style={styles.palette} aria-hidden>
      {tones.map((tone, index) => <View key={tone} style={[styles.strip, { backgroundColor: tone, flex: 4 - index }]} />)}
    </View>
  );
}

export default function Welcome() {
  const { t, lang, setLang, errorText } = useI18n();
  const { metaError, loadMeta } = useSession();
  return (
    <Screen
      footer={
        <View style={ui.stack}>
          <Button title={t('start')} onPress={() => router.push('/quiz')} />
          <Button title={t('haveAccount')} kind="ghost" onPress={() => router.push('/auth?mode=login')} />
        </View>
      }
    >
      <View style={styles.top}>
        <Logo />
        <View style={ui.row} accessibilityRole="radiogroup" accessibilityLabel={t('chooseLanguage')}>
          <Chip label="العربية" selected={lang === 'ar'} onPress={() => void setLang('ar')} />
          <Chip label="English" selected={lang === 'en'} onPress={() => void setLang('en')} />
        </View>
      </View>
      <Palette />
      <T variant="display">{t('welcomeTitle')}</T>
      <T style={styles.body}>{t('welcomeBody')}</T>
      {metaError && (
        <View style={styles.error}>
          <Notice text={errorText('network')} />
          <Button title={t('retry')} kind="secondary" onPress={() => void loadMeta()} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.md, flexWrap: 'wrap', gap: space.sm },
  palette: { flexDirection: 'row', height: 200, gap: space.xs, marginVertical: space.lg },
  strip: { borderRadius: 4 },
  body: { color: colors.ink2, marginTop: space.sm },
  error: { marginTop: space.md, gap: space.sm },
});
