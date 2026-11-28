import type { FirebaseConfig } from './types.js';

// Replace these values with your Firebase project's Web App configuration.
// Firebase Console -> Project settings -> General -> Your apps -> Web app.
export const FIREBASE_CONFIG: FirebaseConfig = {
  apiKey: 'YOUR_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.appspot.com',
  messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
  appId: 'YOUR_APP_ID'
};

window.SCRIMBOOK_FIREBASE_CONFIG = FIREBASE_CONFIG;
