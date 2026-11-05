import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Field, Header, Notice, Screen, T, styles as ui } from '@/components/ui';
import { api, ApiError, type User } from '@/lib/api';
import { colors, space } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';

type Mode = 'register' | 'login' | 'forgot' | 'reset';

export default function Auth() {
  const { t, lang, errorText } = useI18n();
  const params = useLocalSearchParams<{ mode?: Mode }>();
  const { signedIn, currency, pendingLook } = useSession();

  const [mode, setMode] = useState<Mode>(params.mode ?? 'register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = async (result: { token: string; user: User }) => {
    await signedIn(result.token, result.user);
    router.dismissAll();
    router.replace(pendingLook ? '/new-look?auto=1' : '/');
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'register') {
        await finish(await api('/v1/auth/register', 'POST', { email, password, name: name || undefined, language: lang, currency }));
      } else if (mode === 'login') {
        await finish(await api('/v1/auth/login', 'POST', { email, password }));
      } else if (mode === 'forgot') {
        await api('/v1/auth/forgot', 'POST', { email });
        setPassword('');
        setMode('reset');
      } else {
        await finish(await api('/v1/auth/reset', 'POST', { email, code, password }));
      }
    } catch (failure) {
      setError((failure as ApiError).code);
    } finally {
      setBusy(false);
    }
  };

  const switchTo = (next: Mode) => {
    setError(null);
    setMode(next);
  };

  const title = { register: t('authTitleUp'), login: t('authTitleIn'), forgot: t('forgotTitle'), reset: t('forgotTitle') }[mode];
  const action = { register: t('signUp'), login: t('signIn'), forgot: t('sendCode'), reset: t('resetPassword') }[mode];
  const ready = email.includes('@') && (mode === 'forgot' || password.length >= (mode === 'login' ? 1 : 8)) && (mode !== 'reset' || code.length === 6);

  return (
    <Screen footer={<Button title={action} disabled={!ready} busy={busy} onPress={() => void submit()} />}>
      <Header />
      <View style={ui.stack}>
        <T variant="title">{title}</T>
        {mode === 'register' && <T variant="small">{t('authBodyUp')}</T>}
        {mode === 'forgot' && <T variant="small">{t('forgotBody')}</T>}

        {mode === 'register' && <Field label={t('name')} value={name} onChangeText={setName} autoComplete="name" maxLength={80} />}
        <Field
          label={t('email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
          keyboardType="email-address" inputMode="email" autoComplete="email" textContentType="username"
        />
        {mode === 'reset' && <Field label={t('code')} value={code} onChangeText={setCode} keyboardType="number-pad" inputMode="numeric" maxLength={6} autoComplete="one-time-code" />}
        {mode !== 'forgot' && (
          <Field
            label={mode === 'reset' ? t('newPassword') : t('password')} value={password} onChangeText={setPassword} secureTextEntry
            autoCapitalize="none" hint={mode === 'login' ? undefined : t('passwordHint')}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            textContentType={mode === 'login' ? 'password' : 'newPassword'}
          />
        )}
        {error && <Notice text={errorText(error)} />}

        {mode === 'login' && <TextLink label={t('forgot')} onPress={() => switchTo('forgot')} />}
        {mode === 'register' && <TextLink label={t('hasAccount')} onPress={() => switchTo('login')} />}
        {mode !== 'register' && <TextLink label={t('noAccount')} onPress={() => switchTo('register')} />}

        {mode === 'register' && (
          <View style={{ gap: space.xs }}>
            <T variant="caption">{t('agree')}</T>
            <View style={ui.row}>
              <TextLink label={t('terms')} onPress={() => router.push('/legal/terms')} />
              <TextLink label={t('privacy')} onPress={() => router.push('/legal/privacy')} />
            </View>
          </View>
        )}
      </View>
    </Screen>
  );
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [{ minHeight: 44, justifyContent: 'center' }, pressed && ui.pressed]}>
      <T variant="label" style={{ color: colors.accent }}>{label}</T>
    </Pressable>
  );
}
