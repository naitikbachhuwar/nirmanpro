import { initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { classifyFirestoreProbeResponse } from './shopLogic';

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
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

const env = import.meta.env;

const config = {
  apiKey: env.VITE_FIREBASE_API_KEY || '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: env.VITE_FIREBASE_APP_ID || '',
};

const databaseId = (env.VITE_FIREBASE_DATABASE_ID || '').trim() || '(default)';
const recaptchaSiteKey = (env.VITE_FIREBASE_RECAPTCHA_SITE_KEY || '').trim();

export function isFirebaseConfigured(): boolean {
  return Boolean(config.apiKey && config.projectId && config.appId);
}

export function isAppCheckEnabled(): boolean {
  return Boolean(isFirebaseConfigured() && recaptchaSiteKey);
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let appCheckInitialized = false;

function initFirestoreWithSafeCache(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
        experimentalAutoDetectLongPolling: true,
      },
      databaseId
    );
  } catch (err) {
    console.warn('Persistent Firestore cache unavailable, using in-memory cache:', err instanceof Error ? err.message : String(err));
    try {
      return initializeFirestore(
        app,
        {
          localCache: memoryLocalCache(),
          experimentalAutoDetectLongPolling: true,
        },
        databaseId
      );
    } catch {
      return getFirestore(app, databaseId);
    }
  }
}

export async function probeFirestoreReachability(): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!isFirebaseConfigured()) {
    return { ok: true };
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(cachedAuth?.currentUser?.uid || 'probe')}`;
  const controller = new AbortController();
  const timer = typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 5000) : null;
  try {
    const token = cachedAuth?.currentUser ? await cachedAuth.currentUser.getIdToken().catch(() => null) : null;
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(config.apiKey ? { 'x-goog-api-key': config.apiKey } : {}),
      },
    });
    if (res.ok || res.status === 401) {
      return { ok: true };
    }
    const bodyText = await res.text().catch(() => '');
    return classifyFirestoreProbeResponse({
      status: res.status,
      bodyText,
      projectId: config.projectId,
      databaseId,
    });
  } catch {
    // Network abort or transient CORS/offline — let Firestore SDK surface standard offline/timeout handling
    return { ok: true };
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export function getFirebaseServices(): { app: FirebaseApp; auth: Auth; db: Firestore; googleProvider: GoogleAuthProvider } | null {
  if (!isFirebaseConfigured()) return null;
  if (!cachedApp) {
    cachedApp = initializeApp(config);
    if (recaptchaSiteKey && !appCheckInitialized && typeof window !== 'undefined') {
      try {
        initializeAppCheck(cachedApp, {
          provider: new ReCaptchaV3Provider(recaptchaSiteKey),
          isTokenAutoRefreshEnabled: true,
        });
        appCheckInitialized = true;
      } catch (err) {
        console.error('App Check initialization failed:', err instanceof Error ? err.message : String(err));
      }
    }
    cachedAuth = getAuth(cachedApp);
    cachedDb = initFirestoreWithSafeCache(cachedApp);
  }
  return {
    app: cachedApp,
    auth: cachedAuth!,
    db: cachedDb!,
    googleProvider: new GoogleAuthProvider(),
  };
}

export function buildFirestoreErrorInfo(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const user = cachedAuth?.currentUser;
  return {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
}

export function logFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo = logFirestoreError(error, operationType, path);
  throw new Error(JSON.stringify(errInfo));
}
