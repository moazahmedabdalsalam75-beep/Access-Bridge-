import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported, type Analytics } from 'firebase/analytics';
import { getAI, GoogleAIBackend, type AI } from 'firebase/ai';

// Your web app's Firebase configuration for accessbridge-1
const firebaseConfig = {
  apiKey: 'AIzaSyD_jzwySPb8Esy0pSuFolluY4m_5IiP4k0',
  authDomain: 'accessbridge-1.firebaseapp.com',
  projectId: 'accessbridge-1',
  storageBucket: 'accessbridge-1.firebasestorage.app',
  messagingSenderId: '96482318134',
  appId: '1:96482318134:web:256dfe252d7d25a9e1c597',
  measurementId: 'G-Y7G1FLZJPD',
};

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

/**
 * Validates that required Firebase project credentials are present before cloud AI calls.
 */
export function isFirebaseAIConfigured(): boolean {
  return Boolean(firebaseConfig.projectId && firebaseConfig.apiKey && firebaseConfig.appId);
}

/**
 * Singleton Firebase App initialized with the accessbridge-1 configuration.
 */
export const firebaseApp: FirebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

/**
 * Browser-safe Firebase Analytics instance (initialized when supported in the client environment).
 */
export let firebaseAnalytics: Analytics | null = null;
if (typeof window !== 'undefined') {
  void isAnalyticsSupported()
    .then((supported) => {
      if (supported) {
        firebaseAnalytics = getAnalytics(firebaseApp);
      }
    })
    .catch(() => {
      // Analytics unsupported in restricted/sandboxed browser contexts
    });
}

/**
 * Firebase AI Logic service configured with the Gemini Developer API backend.
 */
export const firebaseAI: AI = getAI(firebaseApp, {
  backend: new GoogleAIBackend(),
});
