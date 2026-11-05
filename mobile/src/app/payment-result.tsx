import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Button, Centered, Screen, T } from '@/components/ui';
import { api } from '@/lib/api';
import { colors } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

type State = 'checking' | 'paid' | 'failed' | 'pending';

const ATTEMPTS = 8;
const WAIT_MS = 1500;

/** The app asks the server, which asks the gateway. The browser's word is never trusted. */
export default function PaymentResult() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const { refresh, user, pendingLook } = useSession();
  const [state, setState] = useState<State>('checking');
  const [credits, setCredits] = useState(0);
  const signedIn = !!user;

  useEffect(() => {
    if (!signedIn) return;
    let stopped = false;
    void (async () => {
      for (let attempt = 0; attempt < ATTEMPTS && !stopped; attempt++) {
        const result = await api<{ status: string; credits: number }>(`/v1/payments/${id}`).catch(() => null);
        if (result?.status === 'paid') {
          setCredits(result.credits);
          setState('paid');
          await refresh();
          return;
        }
        if (result?.status === 'failed' || result?.status === 'mismatch') return setState('failed');
        await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
      }
      if (!stopped) setState('pending');
    })();
    return () => {
      stopped = true;
    };
  }, [id, refresh, signedIn]);

  const onward = () => router.replace(state === 'paid' && pendingLook ? '/new-look?auto=1' : '/');

  return (
    <Screen scroll={false} footer={state !== 'checking' && <Button title={t('continue')} onPress={onward} />}>
      <Centered>
        {state === 'checking' && <><ActivityIndicator size="large" color={colors.accent} /><T variant="heading">{t('payChecking')}</T></>}
        {state === 'paid' && (
          <>
            <Feather name="check-circle" size={48} color={colors.good} />
            <T variant="title">{t('paySuccess')}</T>
            <T variant="small">{t('paySuccessBody', { n: credits })}</T>
          </>
        )}
        {state === 'failed' && (
          <>
            <Feather name="x-circle" size={48} color={colors.bad} />
            <T variant="title">{t('payFailed')}</T>
            <T variant="small" style={{ textAlign: 'center' }}>{t('payFailedBody')}</T>
          </>
        )}
        {state === 'pending' && (
          <>
            <Feather name="clock" size={48} color={colors.ink2} />
            <T variant="title">{t('payPending')}</T>
            <T variant="small" style={{ textAlign: 'center' }}>{t('payPendingBody')}</T>
          </>
        )}
      </Centered>
    </Screen>
  );
}
