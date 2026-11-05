import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { Header, Screen, T, styles as ui } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { LEGAL } from '@/lib/strings';

export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc: 'privacy' | 'terms' }>();
  const { t, lang } = useI18n();
  const key = doc === 'terms' ? 'terms' : 'privacy';
  return (
    <Screen>
      <Header title={t(key)} />
      <View style={ui.stack}>
        {LEGAL[key][lang].map((paragraph) => <T key={paragraph}>{paragraph}</T>)}
      </View>
    </Screen>
  );
}
