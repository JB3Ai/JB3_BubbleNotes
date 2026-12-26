import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

// Full Drive scopes configured via AI Studio OAuth setup
export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
] as const;

// Initialize Firebase once using provisioned config
const app = initializeApp(firebaseConfig);

// CRITICAL: Always pass the explicit firestoreDatabaseId (never rely on default)
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
for (const scope of GOOGLE_DRIVE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Strict in-memory cache for Google OAuth access token (never localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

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

// Startup Firestore connectivity probe
export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function initAuth(
  onUserState: (user: User | null, accessToken: string | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      onUserState(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onUserState(null, null);
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string | null }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedAccessToken = credential.accessToken;
    }
    return {
      user: result.user,
      accessToken: cachedAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export interface AuthNoticeInfo {
  message: string;
  code?: string;
  showOpenInNewTab?: boolean;
  helpUrl?: string;
  helpLabel?: string;
}

export function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function formatAuthError(error: unknown): AuthNoticeInfo {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error);
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const inIframe = typeof window !== 'undefined' ? isRunningInIframe() : false;

  switch (code) {
    case 'auth/popup-blocked':
      return {
        code,
        showOpenInNewTab: inIframe,
        message: inIframe
          ? `Your browser blocked the sign-in window inside this embedded preview frame (even if pop-ups are allowed for the outer page). Allow pop-ups for ${host || 'this app'} or open BubbleNote in its own tab.`
          : `Your browser blocked the Google sign-in window for ${host || 'this site'}. Please allow pop-ups for this exact address (and check shields or ad blockers) and try again.`,
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        showOpenInNewTab: inIframe,
        message: inIframe
          ? 'The Google sign-in window closed before finishing. If it closed unexpectedly or showed a Google consent error, try opening BubbleNote in its own tab and signing in there.'
          : 'The Google sign-in window was closed before sign-in finished. Please try again and complete the Google prompt.',
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'A previous sign-in window was already opening. Please wait a moment and click Sign in once.',
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        helpUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`,
        helpLabel: 'Open Firebase Authorized Domains',
        message: `The domain "${host}" is not authorized for Google Sign-In in Firebase project "${firebaseConfig.projectId}". Add it under Authentication → Settings → Authorized domains and retry.`,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        helpUrl: `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`,
        helpLabel: 'Open Firebase Sign-in Providers',
        message: 'Google Sign-In is not enabled in Firebase Authentication yet. Enable Google under Sign-in method and try again.',
      };
    case 'auth/web-storage-unsupported':
      return {
        code,
        showOpenInNewTab: inIframe,
        message: inIframe
          ? 'Third-party cookies or storage are blocked in this embedded frame, which prevents Google Sign-In from completing. Open BubbleNote in its own tab to sign in.'
          : 'Browser storage or cookies are blocked. Enable cookies for this site and try again.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Network error while contacting Google or Firebase Auth. Check your connection, VPN, or browser privacy blockers and try again.',
      };
    case 'auth/internal-error':
    case 'auth/invalid-api-key':
    case 'auth/configuration-not-found':
      return {
        code,
        showOpenInNewTab: inIframe,
        message: `Google Sign-In failed (${code}). Verify Firebase Google Sign-In and authorized domains for "${host}", or try opening BubbleNote in a new tab.`,
      };
    default:
      return {
        code: code || undefined,
        showOpenInNewTab: inIframe,
        message: rawMessage
          ? `Google Sign-In failed: ${rawMessage}`
          : 'Google Sign-In could not complete. Please try again.',
      };
  }
}

export async function reconnectGoogleDrive(): Promise<string> {
  isSigningIn = true;
  try {
    const current = auth.currentUser;
    const result = current
      ? await reauthenticateWithPopup(current, googleProvider)
      : await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain a Google Drive access token. Please try again.');
    }
    cachedAccessToken = credential.accessToken;
    return cachedAccessToken;
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    // Only fall back on account-switch conflicts; never launch a second popup after
    // popup-blocked / popup-closed-by-user / unauthorized-domain errors (browsers block async popups).
    if (code === 'auth/user-mismatch' || code === 'auth/credential-already-in-use') {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Could not obtain a Google Drive access token. Please try again.');
      }
      cachedAccessToken = credential.accessToken;
      return cachedAccessToken;
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}
