import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radius, space } from '@/lib/brand';
import { useI18n } from '@/lib/i18n';

export type IconName = ComponentProps<typeof Feather>['name'];

const variants = StyleSheet.create({
  display: { fontFamily: fonts.display, fontSize: 34, lineHeight: 52, color: colors.ink },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 42, color: colors.ink },
  heading: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 28, color: colors.ink },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 26, color: colors.ink },
  label: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 24, color: colors.ink },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22, color: colors.ink2 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 20, color: colors.ink3 },
});

export function T({ variant = 'body', style, ...props }: TextProps & { variant?: keyof typeof variants }) {
  return <Text {...props} style={[variants[variant], { textAlign: 'auto' } as TextStyle, style]} />;
}

/** The page frame: safe areas, one readable column, and an optional fixed footer. */
export function Screen({ children, footer, scroll = true, padded = true }: {
  children: ReactNode; footer?: ReactNode; scroll?: boolean; padded?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const content = [styles.column, padded && styles.padded];
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {scroll
        ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.grow}><View style={content}>{children}</View></ScrollView>
        : <View style={[content, styles.grow]}>{children}</View>}
      {footer && <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}><View style={styles.column}>{footer}</View></View>}
    </View>
  );
}

export function Header({ title, onBack, right }: { title?: string; onBack?: () => void; right?: ReactNode }) {
  const { t, rtl } = useI18n();
  return (
    <View style={styles.header}>
      <IconButton
        icon={rtl ? 'arrow-right' : 'arrow-left'} label={t('back')}
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
      />
      <T variant="heading" style={styles.headerTitle} numberOfLines={1}>{title}</T>
      <View style={styles.headerSide}>{right}</View>
    </View>
  );
}

export function IconButton({ icon, label, onPress, color = colors.ink }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
    >
      <Feather name={icon} size={22} color={color} />
    </Pressable>
  );
}

export function Button({ title, onPress, kind = 'primary', icon, disabled, busy, style }: {
  title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; icon?: IconName;
  disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const inactive = disabled || busy;
  const textColor = kind === 'primary' ? colors.onInk : kind === 'danger' ? colors.bad : colors.ink;
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ disabled: !!inactive, busy: !!busy }} disabled={inactive} onPress={onPress}
      style={({ pressed }) => [styles.button, styles[kind], pressed && styles.pressed, inactive && styles.disabled, style]}
    >
      {busy
        ? <ActivityIndicator color={textColor} />
        : <>
            {icon && <Feather name={icon} size={18} color={textColor} />}
            <T variant="label" style={{ color: textColor, fontFamily: fonts.semibold }}>{title}</T>
          </>}
    </Pressable>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio" accessibilityState={{ selected }} onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.chipOn, pressed && styles.pressed]}
    >
      <T variant="label" style={selected ? { color: colors.onInk } : undefined}>{label}</T>
    </Pressable>
  );
}

/** A large selectable row. The check mark means color is never the only signal. */
export function OptionCard({ title, hint, selected, onPress, leading }: {
  title: string; hint?: string; selected: boolean; onPress: () => void; leading?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="radio" accessibilityState={{ selected }} onPress={onPress}
      style={({ pressed }) => [styles.option, selected && styles.optionOn, pressed && styles.pressed]}
    >
      {leading}
      <View style={styles.flex}>
        <T variant="label">{title}</T>
        {hint && <T variant="small">{hint}</T>}
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>
        {selected && <Feather name="check" size={14} color={colors.onInk} />}
      </View>
    </Pressable>
  );
}

export function Field({ label, hint, error, ...props }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  return (
    <View style={styles.field}>
      <T variant="label">{label}</T>
      <TextInput
        accessibilityLabel={label} placeholderTextColor={colors.ink3} {...props}
        style={[styles.input, !!error && styles.inputError, props.style]}
      />
      {error ? <T variant="small" style={{ color: colors.bad }} accessibilityLiveRegion="polite">{error}</T> : hint ? <T variant="caption">{hint}</T> : null}
    </View>
  );
}

export function Notice({ text, tone = 'bad' }: { text: string; tone?: 'bad' | 'good' | 'warn' }) {
  const palette = { bad: [colors.badSoft, colors.bad], good: [colors.goodSoft, colors.good], warn: [colors.warnSoft, colors.warn] }[tone];
  return (
    <View style={[styles.notice, { backgroundColor: palette[0] }]} accessibilityLiveRegion="polite">
      <T variant="small" style={{ color: palette[1] }}>{text}</T>
    </View>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

export function Spinner() {
  return <Centered><ActivityIndicator size="large" color={colors.accent} /></Centered>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  grow: { flexGrow: 1 },
  flex: { flex: 1 },
  column: { width: '100%', maxWidth: 520, alignSelf: 'center' },
  padded: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  footer: { borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.paper, paddingHorizontal: space.lg, paddingTop: space.md },
  header: { flexDirection: 'row', alignItems: 'center', height: 56, marginHorizontal: -space.sm, gap: space.xs },
  headerTitle: { flex: 1, textAlign: 'center' },
  headerSide: { minWidth: 44, alignItems: 'flex-end' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  button: { minHeight: 52, borderRadius: radius.md, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, borderWidth: 1 },
  primary: { backgroundColor: colors.ink, borderColor: colors.ink },
  secondary: { backgroundColor: colors.surface, borderColor: colors.control },
  ghost: { backgroundColor: 'transparent', borderColor: 'transparent' },
  danger: { backgroundColor: 'transparent', borderColor: colors.bad },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  chip: { minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.control, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, minHeight: 64, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  optionOn: { borderColor: colors.ink, borderWidth: 2, padding: space.md - 1 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: colors.control, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  field: { gap: space.xs },
  input: { minHeight: 52, borderWidth: 1, borderColor: colors.control, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: space.md, fontFamily: fonts.regular, fontSize: 16, color: colors.ink },
  inputError: { borderColor: colors.bad },
  notice: { padding: space.md, borderRadius: radius.md },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.lg },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stack: { gap: space.md },
});
