import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Button, Centered, Chip, Field, Header, Notice, Screen, T, styles as ui } from '@/components/ui';
import { api, ApiError, type Look } from '@/lib/api';
import { colors, space } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { useMoney, useSession, type PendingLook } from '@/lib/session';

export default function NewLook() {
  const { t, lang, pick, errorText } = useI18n();
  const { auto } = useLocalSearchParams<{ auto?: string }>();
  const { meta, user, currency, setCurrency, pendingLook, setPendingLook, refresh } = useSession();
  const money = useMoney();

  const [occasion, setOccasion] = useState(pendingLook?.occasion ?? '');
  const [budget, setBudget] = useState(pendingLook ? String(pendingLook.budget) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [minBudget, setMinBudget] = useState<{ minor: number | null } | null>(null);
  const started = useRef(false);

  const info = meta?.currencies.find((candidate) => candidate.code === currency);

  const create = useCallback(async (request: PendingLook) => {
    setError(null);
    setMinBudget(null);
    if (!user) {
      setPendingLook(request);
      router.push('/auth');
      return;
    }
    setBusy(true);
    try {
      const look = await api<Look>('/v1/looks', 'POST', request);
      setPendingLook(null);
      await refresh();
      router.replace(`/look/${look.id}`);
    } catch (failure) {
      const problem = failure as ApiError;
      setBusy(false);
      if (problem.code === 'no_credits') {
        setPendingLook(request);
        router.push('/credits');
      } else if (problem.code === 'no_look') {
        setMinBudget({ minor: (problem.data.minBudgetMinor as number | null) ?? null });
      } else {
        setError(problem.code);
      }
    }
  }, [user, setPendingLook, refresh]);

  // Picks the request back up after signing in or topping up.
  useEffect(() => {
    if (auto && pendingLook && user && !started.current) {
      started.current = true;
      void create(pendingLook);
    }
  }, [auto, pendingLook, user, create]);

  const amount = Number(budget.replace(',', '.'));
  const valid = !!occasion && amount > 0;

  if (busy) {
    return (
      <Screen scroll={false}>
        <Centered>
          <ActivityIndicator size="large" color={colors.accent} />
          <T variant="title">{t('creating')}</T>
        </Centered>
      </Screen>
    );
  }

  const decimals = info?.decimals ?? 2;
  const minMajor = minBudget?.minor ? Math.ceil(minBudget.minor / 10 ** decimals) : null;

  return (
    <Screen
      footer={
        <View style={{ gap: space.xs }}>
          <Button title={t('createLook')} disabled={!valid} onPress={() => void create({ occasion, budget: amount, currency })} />
          {user && <T variant="caption" style={{ textAlign: 'center' }}>{t('creditCost')}</T>}
        </View>
      }
    >
      <Header title={t('newLook')} onBack={() => (router.canGoBack() ? router.back() : router.replace(user ? '/home' : '/quiz'))} />
      <View style={{ gap: space.lg }}>
        <View style={ui.stack}>
          <T variant="title">{t('occasionTitle')}</T>
          <View style={ui.wrap} accessibilityRole="radiogroup">
            {meta?.occasions.map((item) => (
              <Chip key={item.id} label={pick(item.name)} selected={occasion === item.id} onPress={() => setOccasion(item.id)} />
            ))}
          </View>
        </View>

        <View style={ui.stack}>
          <T variant="title">{t('budgetTitle')}</T>
          <View style={ui.wrap} accessibilityRole="radiogroup">
            {info?.budgetPresets.map((preset) => (
              <Chip
                key={preset} label={money(preset * 10 ** decimals, currency)} selected={amount === preset}
                onPress={() => setBudget(String(preset))}
              />
            ))}
          </View>
          <Field label={t('budgetLabel')} keyboardType="decimal-pad" inputMode="decimal" value={budget} onChangeText={setBudget} maxLength={10} />
          <T variant="label">{t('currency')}</T>
          <View style={ui.wrap} accessibilityRole="radiogroup">
            {meta?.currencies.map((item) => (
              <Chip
                key={item.code} label={item.symbol[lang] === '$' ? 'USD' : item.symbol[lang]} selected={currency === item.code}
                onPress={() => { setBudget(''); setMinBudget(null); void setCurrency(item.code); }}
              />
            ))}
          </View>
        </View>

        {minBudget && (
          <View style={ui.stack}>
            <Notice
              tone="warn"
              text={`${t('noLook')} ${minBudget.minor ? t('noLookMin', { amount: money(minMajor! * 10 ** decimals, currency) }) : t('noLookNone')}`}
            />
            {minMajor && <Button title={t('useMin')} kind="secondary" onPress={() => { setBudget(String(minMajor)); setMinBudget(null); }} />}
          </View>
        )}
        {error && <Notice text={errorText(error)} />}
      </View>
    </Screen>
  );
}
