import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  initializeAuth,
  inMemoryPersistence,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import { buildApiUrl } from './runtimeBackend';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId?: string;
}

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

let firebaseApp: FirebaseApp | null = null;
let firestoreDb: Firestore | null = null;
let firebaseAuth: Auth | null = null;
let initPromise: Promise<{ ready: boolean; error?: string }> | null = null;
let initErrorMessage: string | null = null;

let isSigningIn = false;
let cachedAccessToken: string | null = null;

function readEnvConfig(): FirebaseClientConfig | null {
  const apiKey = (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim();
  const projectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined)?.trim();
  const appId = (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined)?.trim();

  if (!apiKey || !projectId || !appId) {
    return null;
  }

  return {
    apiKey,
    authDomain:
      (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined)?.trim() ||
      `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket:
      (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined)?.trim() ||
      `${projectId}.firebasestorage.app`,
    messagingSenderId:
      (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined)?.trim() || '',
    appId,
    firestoreDatabaseId:
      (import.meta.env.VITE_FIREBASE_DATABASE_ID as string | undefined)?.trim() || '',
  };
}

function initializeFromConfig(config: FirebaseClientConfig): void {
  if (firebaseApp && firestoreDb && firebaseAuth) return;

  firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  firestoreDb = config.firestoreDatabaseId
    ? getFirestore(firebaseApp, config.firestoreDatabaseId)
    : getFirestore(firebaseApp);
  firebaseAuth = initializeAuth(firebaseApp, {
    persistence: inMemoryPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  void testConnection(firestoreDb);
}

// Synchronously initialize when Vite build-time env vars are supplied (e.g. GitHub Secrets/Vars)
const buildTimeConfig = readEnvConfig();
if (buildTimeConfig) {
  initializeFromConfig(buildTimeConfig);
}

async function fetchRuntimeConfig(): Promise<FirebaseClientConfig | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(buildApiUrl('/api/firebase-config'), {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<FirebaseClientConfig>;
    if (!data.apiKey || !data.projectId || !data.appId) return null;
    return {
      apiKey: data.apiKey,
      authDomain: data.authDomain || `${data.projectId}.firebaseapp.com`,
      projectId: data.projectId,
      storageBucket: data.storageBucket || `${data.projectId}.firebasestorage.app`,
      messagingSenderId: data.messagingSenderId || '',
      appId: data.appId,
      firestoreDatabaseId: data.firestoreDatabaseId || '',
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function ensureFirebaseInitialized(): Promise<{ ready: boolean; error?: string }> {
  if (firebaseApp && firestoreDb && firebaseAuth) {
    return { ready: true };
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const envCfg = readEnvConfig();
    if (envCfg) {
      initializeFromConfig(envCfg);
      return { ready: true };
    }

    const runtimeCfg = await fetchRuntimeConfig();
    if (runtimeCfg) {
      initializeFromConfig(runtimeCfg);
      return { ready: true };
    }

    initErrorMessage =
      'Konfigurasi autentikasi Firebase belum tersedia. Untuk deployment GitHub Pages mandiri, tambahkan GitHub Secrets VITE_FIREBASE_API_KEY & variabel proyek Firebase, atau hubungkan VITE_API_BASE_URL ke server backend aktif.';
    return { ready: false, error: initErrorMessage };
  })();

  return initPromise;
}

export function getDb(): Firestore {
  if (!firestoreDb) {
    throw new Error(initErrorMessage || 'Firestore belum siap.');
  }
  return firestoreDb;
}

export function getAuthInstance(): Auth {
  if (!firebaseAuth) {
    throw new Error(initErrorMessage || 'Firebase Auth belum siap.');
  }
  return firebaseAuth;
}

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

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
  path: string | null
): never {
  const currentUser = firebaseAuth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(dbInstance: Firestore) {
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function initAuth(
  onAuthReady: (user: User | null, accessToken: string | null, initError?: string | null) => void
) {
  let cancelled = false;
  let unsubAuth: (() => void) | null = null;
  let fallbackTimer: number | null = null;

  void ensureFirebaseInitialized().then((status) => {
    if (cancelled) return;
    if (!status.ready || !firebaseAuth) {
      onAuthReady(null, null, status.error ?? 'Konfigurasi Firebase belum tersedia.');
      return;
    }

    const authInstance = firebaseAuth;
    let settled = false;

    fallbackTimer = window.setTimeout(() => {
      if (!settled && !cancelled) {
        settled = true;
        onAuthReady(authInstance.currentUser, cachedAccessToken, null);
      }
    }, 3000);

    unsubAuth = onAuthStateChanged(
      authInstance,
      (user) => {
        if (cancelled) return;
        settled = true;
        if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
        if (!user) {
          cachedAccessToken = null;
          onAuthReady(null, null, null);
          return;
        }
        if (!isSigningIn) {
          onAuthReady(user, cachedAccessToken, null);
        }
      },
      () => {
        if (cancelled) return;
        settled = true;
        if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
        onAuthReady(null, null, null);
      }
    );
  });

  return () => {
    cancelled = true;
    if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
    if (unsubAuth) unsubAuth();
  };
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string | null }> {
  const status = await ensureFirebaseInitialized();
  if (!status.ready || !firebaseAuth) {
    throw new Error(status.error || 'Konfigurasi Firebase belum siap.');
  }

  try {
    isSigningIn = true;
    const result = await signInWithPopup(firebaseAuth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedAccessToken = credential?.accessToken ?? null;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
      throw new Error(
        `Domain "${host}" belum terdaftar di Firebase Authorized Domains. Tambahkan "${host}" di Firebase Console -> Authentication -> Settings -> Authorized domains.`
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Popup login Google diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.');
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Jendela login Google ditutup sebelum proses selesai.');
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error('Provider Google Sign-In belum diaktifkan di Firebase Authentication Console.');
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export async function getFirebaseIdToken(): Promise<string | null> {
  if (!firebaseAuth?.currentUser) return null;
  return firebaseAuth.currentUser.getIdToken();
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  if (firebaseAuth) {
    await firebaseAuth.signOut();
  }
}
