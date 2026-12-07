/* =====================================================================
   js/firebase-config.js  —  THE ONLY FILE YOU MUST EDIT TO CONNECT FIREBASE
   ---------------------------------------------------------------------
   1. Open the Firebase console > Project settings (gear icon) > General.
   2. Scroll to "Your apps" > Web app (</>) and copy the firebaseConfig values.
   3. Paste them below, replacing every "PASTE_..." text.
   ===================================================================== */

export const firebaseConfig = {
  apiKey: "PASTE_YOUR_API_KEY",
  authDomain: "PASTE_YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "PASTE_YOUR_PROJECT_ID",
  storageBucket: "PASTE_YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "PASTE_YOUR_SENDER_ID",
  appId: "PASTE_YOUR_APP_ID",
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
export const USE_FIREBASE_STORAGE = true;

/** True once you have pasted real Firebase values above. */
export function isFirebaseConfigured() {
  return !String(firebaseConfig.apiKey).startsWith("PASTE") && !String(firebaseConfig.projectId).startsWith("PASTE");
}
