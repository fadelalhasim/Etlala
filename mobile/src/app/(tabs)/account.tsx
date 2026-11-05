import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { BodyShape } from '@/components/BodyShape';
import { Button, Chip, Field, Notice, Screen, T, styles as ui, type IconName } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { colors, radius, space } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import type { StringKey } from '@/lib/strings';

function Row({ icon, label, value, onPress }: { icon: IconName; label: string; value?: string; onPress: () => void }) {
  const { rtl } = useI18n();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && ui.pressed]}>
      <Feather name={icon} size={20} color={colors.ink2} />
      <T variant="label" style={ui.flex}>{label}</T>
      {value && <T variant="small">{value}</T>}
      <Feather name={rtl ? 'chevron-left' : 'chevron-right'} size={18} color={colors.ink3} />
    </Pressable>
  );
}

export default function Account() {
  const { t, lang, setLang, pick, errorText } = useI18n();
  const { user, meta, currency, setCurrency, signOut } = useSession();
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Saved on the account too, so emails arrive in the chosen language.
  const changeLanguage = async (next: 'ar' | 'en') => {
    await api('/v1/me', 'PATCH', { language: next }).catch(() => {});
    await setLang(next);
  };

  const leave = async () => {
    await signOut();
    router.replace('/');
  };

  const confirmDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await api('/v1/me', 'DELETE', { password });
      setDeleting(false);
      await leave();
    } catch (failure) {
      setError((failure as ApiError).code);
    } finally {
      setBusy(false);
    }
  };

  const profile = user?.profile;

  return (
    <Screen>
      <T variant="title" style={{ paddingTop: space.sm }}>{t('tabAccount')}</T>
      <T variant="small">{user?.email}</T>

      <View style={[ui.stack, { marginTop: space.md }]}>
        <Row icon="plus-circle" label={t('creditsTitle')} value={String(user?.credits ?? 0)} onPress={() => router.push('/credits')} />

        {profile && (
          <View style={ui.card}>
            <View style={ui.row}>
              <BodyShape shape={profile.bodyShape} size={32} />
              <View style={ui.flex}>
                <T variant="label">{t('myProfile')}</T>
                <T variant="small">
                  {`${t(profile.bodyShape as StringKey)} · ${profile.heightCm} ${t('cm')} · ${profile.weightKg} ${t('kg')}`}
                </T>
              </View>
              <Button title={t('editProfile')} kind="ghost" onPress={() => router.push('/quiz?edit=1')} />
            </View>
          </View>
        )}

        <View style={ui.stack}>
          <T variant="label">{t('language')}</T>
          <View style={ui.row} accessibilityRole="radiogroup">
            <Chip label={t('arabic')} selected={lang === 'ar'} onPress={() => void changeLanguage('ar')} />
            <Chip label={t('english')} selected={lang === 'en'} onPress={() => void changeLanguage('en')} />
          </View>
          <T variant="label">{t('currencySetting')}</T>
          <View style={ui.wrap} accessibilityRole="radiogroup">
            {meta?.currencies.map((item) => (
              <Chip key={item.code} label={pick(item.name)} selected={currency === item.code} onPress={() => void setCurrency(item.code)} />
            ))}
          </View>
        </View>

        <Row icon="shield" label={t('privacy')} onPress={() => router.push('/legal/privacy')} />
        <Row icon="file-text" label={t('terms')} onPress={() => router.push('/legal/terms')} />
        <Button title={t('signOut')} kind="secondary" onPress={() => void leave()} />
        <Button title={t('deleteAccount')} kind="ghost" onPress={() => setDeleting(true)} />
      </View>

      <Modal visible={deleting} transparent animationType="fade" onRequestClose={() => setDeleting(false)}>
        <View style={styles.scrim}>
          <View style={styles.dialog} accessibilityViewIsModal>
            <T variant="heading">{t('deleteTitle')}</T>
            <T variant="small">{t('deleteBody')}</T>
            <Field label={t('password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" autoCapitalize="none" />
            {error && <Notice text={errorText(error)} />}
            <Button title={t('deleteConfirm')} kind="danger" disabled={!password} busy={busy} onPress={() => void confirmDelete()} />
            <Button title={t('cancel')} kind="ghost" onPress={() => setDeleting(false)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingHorizontal: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line },
  scrim: { flex: 1, backgroundColor: 'rgba(30,26,23,0.55)', justifyContent: 'center', padding: space.lg },
  dialog: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm, width: '100%', maxWidth: 440, alignSelf: 'center' },
});
