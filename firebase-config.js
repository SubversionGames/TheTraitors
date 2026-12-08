// Firebase Configuration
// Note: these client-side keys are intentionally public — they identify the
// Firebase project but do not grant access. All access is controlled by
// Firebase Auth and database security rules on the server side.
const firebaseConfig = {
  apiKey: "AIzaSyAXU44lHWMQlAYF9m8fi3cKg_Bo-3OwqL0",
  authDomain: "subversion-the-traitors.firebaseapp.com",
  projectId: "subversion-the-traitors",
  storageBucket: "subversion-the-traitors.firebasestorage.app",
  messagingSenderId: "119241773958",
  appId: "1:119241773958:web:7cddc5f72f9be96458d207",
  databaseURL: "https://subversion-the-traitors-default-rtdb.firebaseio.com"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const database = firebase.database();

// Export for use in other files
window.gameDatabase = database;
