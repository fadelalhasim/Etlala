import { Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Header, IconButton, Notice, Screen, Spinner, T, styles as ui } from '@/components/ui';
import { api, ApiError, type Look, type LookItem } from '@/lib/api';
import { colors, radius, space } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { useMoney } from '@/lib/session';
import type { StringKey } from '@/lib/strings';

const openStore = (url: string) => {
  if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
  else void WebBrowser.openBrowserAsync(url);
};

/** The virtual outfit board: the main piece large, the rest arranged beside it. */
function OutfitBoard({ look }: { look: Look }) {
  const { pick } = useI18n();
  const [main, ...rest] = look.items;
  return (
    <View style={styles.board}>
      <Image source={main.image} style={styles.boardMain} contentFit="cover" accessibilityLabel={pick(main.name)} />
      <View style={styles.boardSide}>
        {rest.slice(0, 3).map((item) => (
          <Image key={item.slot} source={item.image} style={styles.boardSmall} contentFit="cover" accessibilityLabel={pick(item.name)} />
        ))}
      </View>
    </View>
  );
}

export default function LookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, pick, errorText } = useI18n();
  const money = useMoney();
  const insets = useSafeAreaInsets();
  const [look, setLook] = useState<Look | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [swapping, setSwapping] = useState<LookItem | null>(null);

  useEffect(() => {
    api<Look>(`/v1/looks/${id}`).then(setLook, (failure: ApiError) => setError(failure.code));
  }, [id]);

  const update = async (request: Promise<Look>) => {
    setError(null);
    try {
      setLook(await request);
    } catch (failure) {
      setError((failure as ApiError).code);
    }
  };

  if (!look) {
    return <Screen scroll={false}><Header />{error ? <Notice text={errorText(error)} /> : <Spinner />}</Screen>;
  }

  const remove = async () => {
    await api(`/v1/looks/${look.id}`, 'DELETE');
    router.replace('/looks');
  };

  return (
    <Screen>
      <Header
        title={t('yourLook')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
        right={
          <IconButton
            icon="bookmark" color={look.saved ? colors.accent : colors.ink}
            label={look.saved ? t('savedLook') : t('saveLook')}
            onPress={() => void update(api<Look>(`/v1/looks/${look.id}`, 'PATCH', { saved: !look.saved }))}
          />
        }
      />
      <OutfitBoard look={look} />

      <View style={styles.summary}>
        <View style={ui.flex}>
          <T variant="title">{pick(look.occasion.name)}</T>
          {look.sizeHint && <T variant="small">{`${t('sizeHint')}: ${look.sizeHint}`}</T>}
        </View>
        <View style={styles.totals}>
          <T variant="heading">{money(look.totalMinor, look.currency)}</T>
          <T variant="caption">{t('ofBudget', { amount: money(look.budgetMinor, look.currency) })}</T>
        </View>
      </View>
      {error && <Notice text={errorText(error)} />}

      <View style={[ui.card, styles.section]}>
        <T variant="heading">{t('whyTitle')}</T>
        {look.reasons.map((reason) => (
          <View key={reason.key} style={styles.reason}>
            <Feather name="check" size={16} color={colors.accent} style={styles.reasonIcon} />
            <T variant="small" style={ui.flex}>{pick(reason)}</T>
          </View>
        ))}
      </View>

      <T variant="heading" style={styles.section}>{t('piecesTitle')}</T>
      <View style={ui.stack}>
        {look.items.map((item) => (
          <View key={item.slot} style={ui.card}>
            <View style={styles.item}>
              <Image source={item.image} style={styles.itemImage} contentFit="cover" accessibilityLabel={pick(item.name)} />
              <View style={ui.flex}>
                <T variant="caption">{t(`slot_${item.slot}` as StringKey)}</T>
                <T variant="label">{pick(item.name)}</T>
                <T variant="small">{[item.brand, pick(item.store)].filter(Boolean).join(' · ')}</T>
                <T variant="label">{money(item.priceMinor, look.currency)}</T>
              </View>
            </View>
            {!item.available && <T variant="small" style={{ color: colors.bad }}>{t('noLongerAvailable')}</T>}
            <View style={styles.actions}>
              <Button title={t('buy')} icon="external-link" style={ui.flex} disabled={!item.available} onPress={() => openStore(item.buyUrl)} />
              {item.alternatives.length > 0 && (
                <Button title={t('swap')} icon="repeat" kind="secondary" style={ui.flex} onPress={() => setSwapping(item)} />
              )}
            </View>
          </View>
        ))}
      </View>

      <T variant="caption" style={styles.section}>{t('sizeNote')}</T>
      <T variant="caption" style={styles.note}>{t('affiliateNote')}</T>
      <Button title={t('deleteLook')} kind="ghost" onPress={() => void remove()} />

      <Modal visible={!!swapping} transparent animationType="slide" onRequestClose={() => setSwapping(null)}>
        <Pressable style={styles.scrim} accessibilityLabel={t('close')} onPress={() => setSwapping(null)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.md }]}>
          <View style={[ui.column, ui.stack]}>
            <View style={ui.row}>
              <T variant="heading" style={ui.flex}>{t('swapTitle')}</T>
              <IconButton icon="x" label={t('close')} onPress={() => setSwapping(null)} />
            </View>
            <T variant="small">{t('swapHint')}</T>
            <ScrollView style={styles.sheetList} contentContainerStyle={ui.stack}>
              {swapping?.alternatives.map((option) => (
                <Pressable
                  key={option.productId} accessibilityRole="button" accessibilityLabel={pick(option.name)}
                  style={({ pressed }) => [styles.item, pressed && ui.pressed]}
                  onPress={() => {
                    const slot = swapping.slot;
                    setSwapping(null);
                    void update(api<Look>(`/v1/looks/${look.id}/swap`, 'POST', { slot, productId: option.productId }));
                  }}
                >
                  <Image source={option.image} style={styles.itemImage} contentFit="cover" />
                  <View style={ui.flex}>
                    <T variant="label">{pick(option.name)}</T>
                    <T variant="small">{money(option.priceMinor, look.currency)}</T>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  board: { flexDirection: 'row', gap: space.xs, aspectRatio: 1.15, borderRadius: radius.lg, overflow: 'hidden' },
  boardMain: { flex: 2, backgroundColor: colors.sand },
  boardSide: { flex: 1, gap: space.xs },
  boardSmall: { flex: 1, backgroundColor: colors.sand },
  summary: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, marginTop: space.md, marginBottom: space.sm },
  totals: { alignItems: 'flex-end' },
  section: { marginTop: space.md, marginBottom: space.sm, gap: space.sm },
  reason: { flexDirection: 'row', gap: space.sm },
  reasonIcon: { marginTop: 3 },
  item: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  itemImage: { width: 84, height: 104, borderRadius: radius.sm, backgroundColor: colors.sand },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  note: { marginBottom: space.sm },
  scrim: { flex: 1, backgroundColor: 'rgba(30,26,23,0.55)' },
  sheet: { backgroundColor: colors.paper, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg },
  sheetList: { maxHeight: 380 },
});
