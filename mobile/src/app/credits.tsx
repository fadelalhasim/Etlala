import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Button, Header, Notice, OptionCard, Screen, Spinner, T, styles as ui } from '@/components/ui';
import { api, ApiError, type Pack } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useMoney, useSession } from '@/lib/session';
import { buyFromStore, loadStorePrices, storeBillingEnabled, storeLogin } from '@/lib/store';

const isWeb = Platform.OS === 'web';
/** Store rules: the phone apps sell through the stores. The card gateway is web only. */
const useStore = !isWeb && storeBillingEnabled;
/** A release build without store keys must not fall back to the card gateway. */
const unavailable = !isWeb && !storeBillingEnabled && !__DEV__;

const CHECKS = 6;
const CHECK_WAIT_MS = 2000;

export default function Credits() {
  const { t, pick, errorText } = useI18n();
  const { user, currency, pendingLook, refresh } = useSession();
  const money = useMoney();
  const [packs, setPacks] = useState<Pack[] | null>(null);
  const [storePrices, setStorePrices] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const userId = user?.id;

  useEffect(() => {
    if (unavailable || !userId) return;
    void (async () => {
      try {
        const result = await api<{ packs: Pack[] }>(`/v1/packs?currency=${currency}`);
        let shown = result.packs;
        if (useStore) {
          await storeLogin(userId);
          // Picks up a purchase that was paid but interrupted before it was credited.
          await api('/v1/payments/store/sync', 'POST').then(refresh).catch(() => {});
          const ids = shown.flatMap((pack) => (pack.storeProductId ? [pack.storeProductId] : []));
          const prices = await loadStorePrices(ids);
          setStorePrices(prices);
          shown = shown.filter((pack) => pack.storeProductId && prices[pack.storeProductId]);
        }
        setPacks(shown);
        setSelected(shown[1]?.id ?? shown[0]?.id ?? null);
      } catch (failure) {
        setPacks([]);
        setError(failure instanceof ApiError ? failure.code : 'payment_unavailable');
      }
    })();
  }, [currency, userId, refresh]);

  const pack = packs?.find((candidate) => candidate.id === selected);
  const best = packs?.length ? packs[packs.length - 1].id : null;
  const priceOf = (item: Pack) => (useStore ? storePrices[item.storeProductId ?? ''] : money(item.amountMinor, currency));

  const finish = () => router.replace(pendingLook ? '/new-look?auto=1' : '/');

  const payInStore = async (item: Pack) => {
    const outcome = await buyFromStore(item.storeProductId!);
    if (outcome === 'cancelled') return;
    // The store's confirmation can take a moment to reach our server.
    for (let check = 0; check < CHECKS; check++) {
      const result = await api<{ granted: number }>('/v1/payments/store/sync', 'POST').catch(() => null);
      if (result && result.granted > 0) {
        await refresh();
        finish();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, CHECK_WAIT_MS));
    }
    setPending(true);
  };

  const payByCard = async (item: Pack) => {
    const { paymentId, url } = await api<{ paymentId: string; url: string }>('/v1/payments/checkout', 'POST', {
      packId: item.id, currency, returnTo: isWeb ? 'web' : 'native',
    });
    if (isWeb) {
      window.location.assign(url);
      return;
    }
    await WebBrowser.openAuthSessionAsync(url, Linking.createURL('payment-result'));
    router.replace(`/payment-result?id=${paymentId}`);
  };

  const pay = async () => {
    if (!pack) return;
    setBusy(true);
    setError(null);
    setPending(false);
    try {
      await (useStore ? payInStore(pack) : payByCard(pack));
      // On the web the page has already moved on to the payment provider.
      if (!isWeb) setBusy(false);
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.code : 'payment_unavailable');
      setBusy(false);
    }
  };

  return (
    <Screen footer={pack && <Button title={t('pay', { amount: priceOf(pack) })} icon="lock" busy={busy} onPress={() => void pay()} />}>
      <Header title={t('creditsTitle')} />
      <View style={ui.stack}>
        <T variant="small">{t('creditsBody')}</T>
        <T variant="label">{t('youHave', { n: user?.credits ?? 0 })}</T>
        {unavailable && <Notice text={t('storeUnavailable')} tone="warn" />}
        {!packs && !error && !unavailable && <Spinner />}
        {packs?.length === 0 && !error && <Notice text={t('storeUnavailable')} tone="warn" />}
        <View style={ui.stack} accessibilityRole="radiogroup">
          {packs?.map((item) => (
            <OptionCard
              key={item.id}
              title={`${pick(item.name)} · ${priceOf(item)}`}
              hint={[
                !useStore && item.credits > 1 ? t('perLook', { amount: money(Math.round(item.amountMinor / item.credits), currency) }) : null,
                item.id === best ? t('bestValue') : null,
              ].filter(Boolean).join(' · ') || undefined}
              selected={selected === item.id}
              onPress={() => setSelected(item.id)}
            />
          ))}
        </View>
        {pending && <Notice text={t('payPendingBody')} tone="warn" />}
        {error && <Notice text={errorText(error)} />}
        <T variant="caption">{useStore ? t('storePay') : t('securePay')}</T>
      </View>
    </Screen>
  );
}
