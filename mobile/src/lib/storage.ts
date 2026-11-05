import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN = 'session_token';

/** The session token lives in the device keychain. The web preview has none. */
export const tokenStore = {
  get: () => (Platform.OS === 'web' ? AsyncStorage.getItem(TOKEN) : SecureStore.getItemAsync(TOKEN)),
  set: (value: string) => (Platform.OS === 'web' ? AsyncStorage.setItem(TOKEN, value) : SecureStore.setItemAsync(TOKEN, value)),
  clear: () => (Platform.OS === 'web' ? AsyncStorage.removeItem(TOKEN) : SecureStore.deleteItemAsync(TOKEN)),
};

export async function readJson<T>(key: string): Promise<T | null> {
  try {
    const value = await AsyncStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
}

export const writeJson = (key: string, value: unknown) =>
  value === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, JSON.stringify(value));
