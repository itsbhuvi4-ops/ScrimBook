import type { FirebaseConfig } from './types.js';

// Firebase Web App configuration for project tnscrims-9950c.
export const FIREBASE_CONFIG: FirebaseConfig = {
  apiKey: 'AIzaSyCdjEKrkTsSH4WJOICG5JRpK0cxTmhXoLM',
  authDomain: 'tnscrims-9950c.firebaseapp.com',
  projectId: 'tnscrims-9950c',
  storageBucket: 'tnscrims-9950c.firebasestorage.app',
  messagingSenderId: '381451866186',
  appId: '1:381451866186:web:51219a2a4a9a080089d6b3'
};

// Local development uses emulators by default so localhost never writes to the live project.
// Add ?firebaseEmulator=0 only when intentionally testing against the remote Firebase project.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const remoteFirebaseOptOut = new URLSearchParams(window.location.search).get('firebaseEmulator') === '0';
export const USE_FIREBASE_EMULATORS = LOCAL_HOSTS.has(window.location.hostname) && !remoteFirebaseOptOut;

window.SCRIMBOOK_FIREBASE_CONFIG = FIREBASE_CONFIG;
