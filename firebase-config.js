/* =====================================================================
   js/firebase-config.js  —  THE ONLY FILE YOU MUST EDIT TO CONNECT FIREBASE
   ---------------------------------------------------------------------
   1. Open the Firebase console > Project settings (gear icon) > General.
   2. Scroll to "Your apps" > Web app (</>) and copy the firebaseConfig values.
   3. Paste them below, replacing every "PASTE_..." text.
   ===================================================================== */

export const firebaseConfig = {
   apiKey: "AIzaSyDmcEDzT7Ix5OnkOk0vz7QiGaXXbQftD1Y",
  authDomain: "ojt-tracker-ab3d7.firebaseapp.com",
  projectId: "ojt-tracker-ab3d7",
  storageBucket: "ojt-tracker-ab3d7.firebasestorage.app",
  messagingSenderId: "44351382406",
  appId: "1:44351382406:web:0afd582b038de631064207",
  measurementId: "G-M3DDW65TJJ"
};

/* ---------------------------------------------------------------------
   WHERE SHOULD LOGBOOK / DTR PICTURES BE STORED?

   true  = Firebase Storage (the recommended, standard way).
           NOTE: Firebase Storage now requires the pay-as-you-go "Blaze"
           plan (a card is needed, but small usage stays free).

   false = Firestore fallback. No billing needed. Pictures are shrunk in
           the browser (about 1400 px, under ~700 KB each) and saved
           inside Firestore. Everything else works exactly the same.

   You can switch later; pictures saved in one mode stay readable in
   the other mode.
   --------------------------------------------------------------------- */
export const USE_FIREBASE_STORAGE = false;

/** True once you have pasted real Firebase values above. */
export function isFirebaseConfigured() {
  return !String(firebaseConfig.apiKey).startsWith("PASTE") && !String(firebaseConfig.projectId).startsWith("PASTE");
}
