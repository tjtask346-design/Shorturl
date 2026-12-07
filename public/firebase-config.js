// ⬇️ Replace ALL 6 values below with your Firebase project config
// Firebase Console → Project Settings ⚙️ → General → Your apps → Web app
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, setPersistence, browserLocalPersistence }
  from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';

const firebaseConfig = {
  apiKey:            "AIzaSyBtYVWxjS2T5G7I6N75bRZ5QjUa5b-xuiA",
  authDomain:        "sh0rtlinx.firebaseapp.com",
  projectId:         "sh0rtlinx",
  storageBucket:     "sh0rtlinx.firebasestorage.app",
  messagingSenderId: "475675072207",
  appId:             "1:475675072207:web:0fce03a64b51ffa86349ba"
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
