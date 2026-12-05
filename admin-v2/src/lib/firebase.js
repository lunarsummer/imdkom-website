import { initializeApp } from "firebase/app";
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  setDoc,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  writeBatch,
} from "firebase/firestore";
import {
  getAuth,
  connectAuthEmulator,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  createUserWithEmailAndPassword,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyAhtv22cqn4wrfqOSFSeG77grPl-dgvKSw",
  authDomain: "imdkomyk-9695a.firebaseapp.com",
  projectId: "imdkomyk-9695a",
  storageBucket: "imdkomyk-9695a.firebasestorage.app",
  messagingSenderId: "251470015590",
  appId: "1:251470015590:web:6837e86b03aca1d517d1a7",
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

if (import.meta.env.VITE_USE_EMULATOR === "true" && !globalThis.__IMDKOM_EMULATOR_CONNECTED__) {
  globalThis.__IMDKOM_EMULATOR_CONNECTED__ = true;
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}

export {
  app,
  db,
  auth,
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  setDoc,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  writeBatch,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  createUserWithEmailAndPassword,
};
