import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyBH-9ETxfT4yIC89c6vM0jFezu2YtdwtM8',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'sistema-call.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'sistema-call',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'sistema-call.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '427617419827',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:427617419827:web:a8087a7fb16b95347ad946',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);
