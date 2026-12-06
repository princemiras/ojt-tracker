/* =====================================================================
   js/db.js  —  ALL Firestore reads/writes live here
   ---------------------------------------------------------------------
   Collections (every document has a "uid" field = the owner's Firebase user id)
     users/{uid}                 account info
     studentProfiles/{uid}       name, student id, school, course, company
     ojtSettings/{uid}           required hours, schedule, grace, holidays
     attendance/{uid}_{date}     daily attendance records
     previousRecords/{uid}_{date}  records encoded from a physical logbook
     logbookUploads/{id}         logbook / DTR picture details
     logbookImages/{id}          picture data (ONLY when USE_FIREBASE_STORAGE=false)

   The document id "{uid}_{date}" is what makes duplicate dates impossible:
   there can only ever be one document per student per date, across BOTH
   attendance and previousRecords (the security rules enforce this too).
   ===================================================================== */
import {
  db,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  onSnapshot,
  writeBatch,
  serverTimestamp,
} from "./firebase.js";
import { normalizeSettings } from "./calc.js";

export const COLLECTION = { daily: "attendance", previous: "previousRecords" };
export const recordId = (uid, date) => `${uid}_${date}`;

const fromSnap = (d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) });

/* ------------------------------ live listeners ------------------------------ */

/**
 * Starts live listeners. Whenever data changes in Firestore the callbacks fire,
 * which is why the dashboard updates immediately after any change.
 * Returns a function that stops all listeners.
 */
export function listenAll(uid, handlers) {
  const onError = handlers.onError || console.error;
  const stops = [];

  stops.push(
    onSnapshot(doc(db, "studentProfiles", uid), (s) => handlers.profile(s.exists() ? fromSnap(s) : null), onError)
  );
  stops.push(
    onSnapshot(doc(db, "ojtSettings", uid), (s) => handlers.settings(s.exists() ? fromSnap(s) : null), onError)
  );
  const byOwner = (name) => query(collection(db, name), where("uid", "==", uid));
  stops.push(onSnapshot(byOwner("attendance"), (s) => handlers.daily(s.docs.map(fromSnap)), onError));
  stops.push(onSnapshot(byOwner("previousRecords"), (s) => handlers.previous(s.docs.map(fromSnap)), onError));
  stops.push(onSnapshot(byOwner("logbookUploads"), (s) => handlers.uploads(s.docs.map(fromSnap)), onError));
  return () => stops.forEach((stop) => stop());
}

/* ------------------------------ account setup ------------------------------ */

/** Creates users, studentProfiles and ojtSettings documents (used at registration). */
export async function createAccountDocs(uid, email, profile, requiredHours) {
  const batch = writeBatch(db);
  batch.set(doc(db, "users", uid), { uid, email, role: "student", createdAt: serverTimestamp() });
  batch.set(doc(db, "studentProfiles", uid), { uid, email, ...profile, createdAt: serverTimestamp() });
  batch.set(doc(db, "ojtSettings", uid), {
    uid,
    ...normalizeSettings({ requiredHours }),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

/** Safety net: if an account exists but its documents are missing, create them. */
export async function ensureAccountDocs(user) {
  const profileSnap = await getDoc(doc(db, "studentProfiles", user.uid));
  if (profileSnap.exists()) return;
  await createAccountDocs(
    user.uid,
    user.email || "",
    { fullName: user.displayName || "", studentId: "", school: "", course: "", company: "", supervisor: "" },
    486
  );
}

/* ------------------------------ profile & settings ------------------------------ */

export async function saveProfile(uid, profile) {
  await setDoc(doc(db, "studentProfiles", uid), { uid, ...profile, updatedAt: serverTimestamp() }, { merge: true });
}

export async function saveSettings(uid, settings) {
  await setDoc(doc(db, "ojtSettings", uid), { uid, ...settings, updatedAt: serverTimestamp() });
}

/* ------------------------------ attendance records ------------------------------ */

/**
 * Saves a record (create or edit).
 *  kind:     "daily" | "previous"
 *  data:     { date, timeIn, timeOut, statusMode, remarks, status, lateMinutes, renderedMinutes, counted }
 *  original: the record being edited (or null when adding a new one)
 * Throws an Error with a friendly message when the date is already used.
 */
export async function saveRecord(uid, kind, data, original) {
  const col = COLLECTION[kind];
  const id = recordId(uid, data.date);

  // Duplicate check (only needed when this is a new record, or the date changed).
  if (!original || original.id !== id) {
    for (const name of Object.values(COLLECTION)) {
      const existing = await getDoc(doc(db, name, id));
      if (existing.exists()) {
        throw new Error(
          "A record for this date already exists. Open it from Attendance History and edit it instead."
        );
      }
    }
  }

  const payload = {
    uid,
    date: data.date,
    timeIn: data.timeIn || "",
    timeOut: data.timeOut || "",
    statusMode: data.statusMode || "auto",
    remarks: (data.remarks || "").slice(0, 500),
    // Snapshot of the calculation at save time (the app always recalculates live from the settings).
    status: data.status,
    lateMinutes: data.lateMinutes,
    renderedMinutes: data.renderedMinutes,
    counted: data.counted,
    createdAt: original && original.createdAt ? original.createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (original && original.id !== id) {
    // The date was changed: delete the old document and create the new one together.
    const batch = writeBatch(db);
    batch.delete(doc(db, col, original.id));
    batch.set(doc(db, col, id), payload);
    await batch.commit();
  } else {
    await setDoc(doc(db, col, id), payload);
  }
  return { id };
}

export async function deleteRecord(kind, id) {
  await deleteDoc(doc(db, COLLECTION[kind], id));
}

/* ------------------------------ logbook uploads ------------------------------ */

export async function saveUploadDoc(id, data) {
  await setDoc(doc(db, "logbookUploads", id), { ...data, updatedAt: serverTimestamp() }, { merge: true });
}

export async function deleteUploadDoc(id) {
  await deleteDoc(doc(db, "logbookUploads", id));
}

export async function saveImageDoc(id, uid, dataUrl) {
  await setDoc(doc(db, "logbookImages", id), { uid, dataUrl, createdAt: serverTimestamp() });
}

export async function getImageDoc(id) {
  const snap = await getDoc(doc(db, "logbookImages", id));
  return snap.exists() ? snap.data() : null;
}

export async function deleteImageDoc(id) {
  await deleteDoc(doc(db, "logbookImages", id));
}
