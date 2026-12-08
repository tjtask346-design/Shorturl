import admin from './firebase.js';

let firestoreInstance = null;
let isInitialized = false;
let lastError = null;

export function getFirestore() {
  if (!firestoreInstance) {
    try {
      firestoreInstance = admin.firestore();
      // Use a reasonable timeout for network calls
      firestoreInstance.settings({ ignoreUndefinedProperties: true });
      isInitialized = true;
      console.log('[Firestore] ✅ Client initialized');
    } catch (e) {
      lastError = e.message;
      console.error('[Firestore] ❌ Init failed:', e.message);
      throw e;
    }
  }
  return firestoreInstance;
}

export function getFirestoreState() {
  return { isInitialized, lastError };
}

export async function pingFirestore() {
  try {
    const fs = getFirestore();
    // Cheap read: get a doc that likely doesn't exist
    await fs.collection('_health').doc('ping').get();
    return { ok: true };
  } catch (err) {
    lastError = err.message;
    return { ok: false, error: err.message, code: err.code };
  }
}
