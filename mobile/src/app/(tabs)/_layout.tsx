import { Feather } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { colors, fonts } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

export default function TabsLayout() {
  const { t } = useI18n();
  const { user } = useSession();
  if (!user) return <Redirect href="/" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.ink3,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 12 },
      }}
    >
      <Tabs.Screen name="home" options={{ title: t('tabHome'), tabBarIcon: ({ color }) => <Feather name="home" size={22} color={color as string} /> }} />
      <Tabs.Screen name="looks" options={{ title: t('tabLooks'), tabBarIcon: ({ color }) => <Feather name="layers" size={22} color={color as string} /> }} />
      <Tabs.Screen name="account" options={{ title: t('tabAccount'), tabBarIcon: ({ color }) => <Feather name="user" size={22} color={color as string} /> }} />
    </Tabs>
  );
}
