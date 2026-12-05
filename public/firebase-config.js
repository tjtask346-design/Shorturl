// ⬇️ Replace ALL 6 values below with your Firebase project config
// Firebase Console → Project Settings ⚙️ → General → Your apps → Web app
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, setPersistence, browserLocalPersistence }
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';

const firebaseConfig = {
  apiKey:            "REPLACE_WITH_API_KEY",
  authDomain:        "REPLACE_WITH_PROJECT.firebaseapp.com",
  projectId:         "REPLACE_WITH_PROJECT_ID",
  storageBucket:     "REPLACE_WITH_PROJECT.appspot.com",
  messagingSenderId: "REPLACE_WITH_SENDER_ID",
  appId:             "REPLACE_WITH_APP_ID"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

setPersistence(auth, browserLocalPersistence).catch(() => {});

// Globals for non-module scripts
window.slxAuth = auth;
window.slxGetToken = async () => {
  if (!auth.currentUser) return localStorage.getItem('slx_idToken');
  try {
    const t = await auth.currentUser.getIdToken();
    localStorage.setItem('slx_idToken', t);
    return t;
  } catch {
    return localStorage.getItem('slx_idToken');
  }
};
