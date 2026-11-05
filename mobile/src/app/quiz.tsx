import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { BodyShape } from '@/components/BodyShape';
import { Button, Field, Header, Notice, OptionCard, Screen, T, styles as ui } from '@/components/ui';
import { ApiError, type Profile } from '@/lib/api';
import { colors, radius, space } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import type { StringKey } from '@/lib/strings';

const SKIN = ['#F6E0CF', '#EBC8A8', '#D8A67C', '#B97F55', '#8A5636', '#5A3623'];
const UNDERTONES = ['warm', 'cool', 'neutral'] as const;
const STEPS = 5;

export default function Quiz() {
  const { t, errorText } = useI18n();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const { meta, user, draft, saveProfile } = useSession();
  const existing = user?.profile ?? draft;

  const [step, setStep] = useState(0);
  const [section, setSection] = useState<Profile['section'] | null>(existing?.section ?? null);
  const [modest, setModest] = useState(existing?.modest ?? false);
  const [skinDepth, setSkinDepth] = useState<number | null>(existing?.skinDepth ?? null);
  const [undertone, setUndertone] = useState<Profile['undertone'] | null>(existing?.undertone ?? null);
  const [bodyShape, setBodyShape] = useState<string | null>(existing?.bodyShape ?? null);
  const [height, setHeight] = useState(existing ? String(existing.heightCm) : '');
  const [weight, setWeight] = useState(existing ? String(existing.weightKg) : '');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const heightCm = Number(height);
  const weightKg = Number(weight);
  const heightOk = Number.isInteger(heightCm) && heightCm >= 120 && heightCm <= 230;
  const weightOk = Number.isInteger(weightKg) && weightKg >= 30 && weightKg <= 250;
  const shapes = section ? meta?.bodyShapes[section] ?? [] : [];

  const canContinue = [!!section, !!skinDepth, !!undertone, !!bodyShape && shapes.includes(bodyShape), true][step];

  const next = async () => {
    if (step < STEPS - 1) return setStep(step + 1);
    setTouched(true);
    if (!heightOk || !weightOk) return;
    setBusy(true);
    setError(null);
    try {
      await saveProfile({
        section: section!, skinDepth: skinDepth!, undertone: undertone!, bodyShape: bodyShape!, heightCm, weightKg,
        modest: section === 'women' && modest,
      });
      if (edit) router.back();
      else router.replace('/new-look');
    } catch (failure) {
      setError((failure as ApiError).code);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Button title={step === STEPS - 1 ? t('done') : t('next')} disabled={!canContinue} busy={busy} onPress={() => void next()} />}>
      <Header title={t('stepOf', { a: step + 1, b: STEPS })} onBack={step > 0 ? () => setStep(step - 1) : undefined} />
      <View style={styles.progress} aria-hidden>
        {Array.from({ length: STEPS }, (_, index) => <View key={index} style={[styles.tick, index <= step && styles.tickOn]} />)}
      </View>

      {step === 0 && (
        <View style={ui.stack}>
          <T variant="title">{t('sectionTitle')}</T>
          <View style={ui.stack} accessibilityRole="radiogroup">
            <OptionCard title={t('women')} selected={section === 'women'} onPress={() => setSection('women')} />
            <OptionCard title={t('men')} selected={section === 'men'} onPress={() => setSection('men')} />
          </View>
          {section === 'women' && (
            <View style={[ui.card, ui.row]}>
              <View style={ui.flex}>
                <T variant="label">{t('modestLabel')}</T>
                <T variant="small">{t('modestHint')}</T>
              </View>
              <Switch
                accessibilityLabel={t('modestLabel')} value={modest} onValueChange={setModest}
                trackColor={{ true: colors.accent, false: colors.control }} thumbColor={colors.surface}
              />
            </View>
          )}
        </View>
      )}

      {step === 1 && (
        <View style={ui.stack}>
          <T variant="title">{t('skinTitle')}</T>
          <T variant="small">{t('skinHint')}</T>
          <View style={styles.swatches} accessibilityRole="radiogroup">
            {SKIN.map((hex, index) => {
              const depth = index + 1;
              const selected = skinDepth === depth;
              const label = t(`skin${depth}` as StringKey);
              return (
                <Pressable
                  key={hex} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={label}
                  onPress={() => setSkinDepth(depth)}
                  style={({ pressed }) => [styles.swatchCell, pressed && ui.pressed]}
                >
                  <View style={[styles.swatch, { backgroundColor: hex }, selected && styles.swatchOn]}>
                    {selected && <Feather name="check" size={22} color={depth >= 4 ? colors.onInk : colors.ink} />}
                  </View>
                  <T variant="small" style={[styles.center, selected && { color: colors.ink }]}>{label}</T>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {step === 2 && (
        <View style={ui.stack}>
          <T variant="title">{t('undertoneTitle')}</T>
          <T variant="small">{t('undertoneHint')}</T>
          <View style={ui.stack} accessibilityRole="radiogroup">
            {UNDERTONES.map((key) => (
              <OptionCard
                key={key} title={t(key)} hint={t(`${key}Hint` as StringKey)} selected={undertone === key}
                onPress={() => setUndertone(key)}
              />
            ))}
          </View>
        </View>
      )}

      {step === 3 && (
        <View style={ui.stack}>
          <T variant="title">{t('bodyTitle')}</T>
          <T variant="small">{t('bodyHint')}</T>
          <View style={ui.stack} accessibilityRole="radiogroup">
            {shapes.map((shape) => (
              <OptionCard
                key={shape} title={t(shape as StringKey)} hint={t(`${shape}Hint` as StringKey)} selected={bodyShape === shape}
                onPress={() => setBodyShape(shape)} leading={<BodyShape shape={shape} size={36} />}
              />
            ))}
          </View>
        </View>
      )}

      {step === 4 && (
        <View style={ui.stack}>
          <T variant="title">{t('measuresTitle')}</T>
          <T variant="small">{t('measuresHint')}</T>
          <Field
            label={t('height')} keyboardType="number-pad" inputMode="numeric" value={height} onChangeText={setHeight} maxLength={3}
            error={touched && !heightOk ? t('heightError') : null}
          />
          <Field
            label={t('weight')} keyboardType="number-pad" inputMode="numeric" value={weight} onChangeText={setWeight} maxLength={3}
            error={touched && !weightOk ? t('weightError') : null}
          />
          <T variant="caption">{t('privacyNote')}</T>
          {error && <Notice text={errorText(error)} />}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', gap: space.xs, marginBottom: space.lg },
  tick: { flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.line },
  tickOn: { backgroundColor: colors.accent },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  swatchCell: { width: '33.33%', alignItems: 'center', gap: space.xs, minHeight: 44 },
  swatch: { width: 72, height: 72, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(30,26,23,0.15)' },
  swatchOn: { borderWidth: 3, borderColor: colors.ink },
  center: { textAlign: 'center' },
});
