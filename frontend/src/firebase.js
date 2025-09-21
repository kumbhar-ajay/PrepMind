import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyAygH4SqLooeLlVfQJqmPzywAqHcrjZ9lA",
  authDomain: "prepmind-bb3b1.firebaseapp.com",
  projectId: "prepmind-bb3b1",
  storageBucket: "prepmind-bb3b1.firebasestorage.app",
  messagingSenderId: "594883985184",
  appId: "1:594883985184:web:e519acb3bab4de9fbae145",
  measurementId: "G-WH5GWGF50R"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
