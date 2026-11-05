import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { LookCard } from '@/components/LookCard';
import { Button, Centered, Chip, Notice, Screen, Spinner, T, styles as ui } from '@/components/ui';
import { api, ApiError, type Look } from '@/lib/api';
import { space } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';

export default function Looks() {
  const { t, errorText } = useI18n();
  const [looks, setLooks] = useState<Look[] | null>(null);
  const [savedOnly, setSavedOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    api<{ looks: Look[] }>('/v1/looks').then(
      (result) => { setLooks(result.looks); setError(null); },
      (failure: ApiError) => setError(failure.code),
    );
  }, []));

  const shown = (looks ?? []).filter((look) => !savedOnly || look.saved);

  return (
    <Screen>
      <T variant="title" style={{ paddingTop: space.sm }}>{t('tabLooks')}</T>
      {error && <Notice text={errorText(error)} />}
      {!looks && !error && <Spinner />}
      {looks?.length === 0 && (
        <Centered>
          <T variant="heading">{t('emptyLooks')}</T>
          <T variant="small" style={{ textAlign: 'center' }}>{t('emptyLooksBody')}</T>
          <Button title={t('newLook')} icon="plus" onPress={() => router.push('/new-look')} />
        </Centered>
      )}
      {!!looks?.length && (
        <View style={[ui.stack, { marginTop: space.sm }]}>
          <View style={ui.row} accessibilityRole="radiogroup">
            <Chip label={t('filterAll')} selected={!savedOnly} onPress={() => setSavedOnly(false)} />
            <Chip label={t('filterSaved')} selected={savedOnly} onPress={() => setSavedOnly(true)} />
          </View>
          {shown.length === 0 && <T variant="small">{t('noSaved')}</T>}
          {shown.map((look) => <LookCard key={look.id} look={look} />)}
        </View>
      )}
    </Screen>
  );
}
