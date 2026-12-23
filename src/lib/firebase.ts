import {initializeApp} from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreClient(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId;
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      databaseId,
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          experimentalAutoDetectLongPolling: true,
          localCache: memoryLocalCache(),
        },
        databaseId,
      );
    } catch {
      return getFirestore(app, databaseId);
    }
  }
}

export const db = createFirestoreClient();
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

export function isNetworkOrOfflineError(error: unknown): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as {code?: unknown}).code).toLowerCase()
      : '';
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code.includes('network-request-failed') ||
    code.includes('unavailable') ||
    msg.includes('network-request-failed') ||
    msg.includes('fetching auth token failed') ||
    msg.includes('the client is offline') ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror')
  );
}

export async function ensureAuthToken(user: User, forceRefresh = false): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await user.getIdToken(forceRefresh && attempt === 0);
      return true;
    } catch (error) {
      if (isNetworkOrOfflineError(error) && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        continue;
      }
      return false;
    }
  }
  return false;
}

export async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first.');
  }
  return user.getIdToken();
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function hasValidFirebaseConfig(): boolean {
  return Boolean(
    firebaseConfig.projectId &&
      firebaseConfig.apiKey &&
      firebaseConfig.appId &&
      firebaseConfig.firestoreDatabaseId &&
      firebaseConfig.projectId !== 'remixed-project-id',
  );
}

export async function testConnection(): Promise<boolean> {
  if (!hasValidFirebaseConfig()) {
    console.error('Please check your Firebase configuration.');
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (auth.currentUser) {
      const tokenOk = await ensureAuthToken(auth.currentUser);
      if (!tokenOk) {
        return false;
      }
    }
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const lower = msg.toLowerCase();
    // Security rules deny reads to test/connection, which confirms the backend is reachable.
    if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
      return true;
    }
    if (lower.includes('network-request-failed') || lower.includes('fetching auth token failed')) {
      return false;
    }
    if (lower.includes('the client is offline')) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
        return true;
      } catch (retryErr) {
        const retryMsg = (retryErr instanceof Error ? retryErr.message : String(retryErr)).toLowerCase();
        if (retryMsg.includes('missing or insufficient permissions') || retryMsg.includes('permission-denied')) {
          return true;
        }
        if (
          typeof navigator !== 'undefined' &&
          navigator.onLine !== false &&
          !retryMsg.includes('network-request-failed') &&
          !retryMsg.includes('fetching auth token failed')
        ) {
          console.warn('Firestore connection check failed while offline or unreachable:', retryErr);
        }
        return false;
      }
    }
    return true;
  }
}

export function getFriendlyFirestoreMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (lower.includes('quota exceeded')) {
    return 'Daily database quota has been reached. It resets at midnight Pacific time.';
  }
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return 'You do not have permission to perform this action. Please make sure you are signed in with a verified account.';
  }
  if (
    lower.includes('offline') ||
    lower.includes('unavailable') ||
    lower.includes('network-request-failed') ||
    lower.includes('fetching auth token failed')
  ) {
    return 'Unable to reach the database right now. Check your internet connection and try again.';
  }
  return 'Something went wrong while saving your data. Please try again.';
}
