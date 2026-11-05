import { Redirect } from 'expo-router';
import { useSession } from '@/lib/session';

/** Sends each customer to the right place when the app opens. */
export default function Index() {
  const { user, draft } = useSession();
  if (user?.profile) return <Redirect href="/home" />;
  if (user) return <Redirect href="/quiz" />;
  if (draft) return <Redirect href="/new-look" />;
  return <Redirect href="/welcome" />;
}
