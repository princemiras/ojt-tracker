/* =====================================================================
   js/store.js  —  the app's single source of truth
   ---------------------------------------------------------------------
   Firestore listeners push raw data in here. Every time something changes
   we recalculate every record and the totals ONCE, so the dashboard,
   history and reports can never disagree.
   ===================================================================== */
import { normalizeSettings, withCalc, summarize } from "./calc.js";

export const state = {
  user: null,
  profile: null,
  settings: normalizeSettings({}),
  daily: [], // raw documents from "attendance"
  previous: [], // raw documents from "previousRecords"
  uploads: [], // raw documents from "logbookUploads"
  records: [], // daily + previous, each with .source and .calc, newest first
  summary: null,
  loaded: { profile: false, settings: false, daily: false, previous: false, uploads: false },
};

const subscribers = new Set();

export function subscribe(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

/** Merge new data into the state, recalculate everything, tell the pages. */
export function update(patch) {
  Object.assign(state, patch);
  derive();
  subscribers.forEach((fn) => fn());
}

export function markLoaded(key) {
  state.loaded[key] = true;
}

export function isReady() {
  return Object.values(state.loaded).every(Boolean);
}

function derive() {
  const all = [
    ...state.daily.map((r) => ({ ...r, source: "daily" })),
    ...state.previous.map((r) => ({ ...r, source: "previous" })),
  ];
  state.records = withCalc(all, state.settings).sort((a, b) => b.date.localeCompare(a.date));
  state.summary = summarize(state.records, state.settings, new Date());
}
derive();

export function findRecordByDate(date) {
  return state.records.find((r) => r.date === date) || null;
}

/** Logbook pictures whose date coverage includes this date. */
export function evidenceFor(date) {
  return state.uploads.filter((u) => u.dateFrom && u.dateFrom <= date && date <= (u.dateTo || u.dateFrom));
}

export function displayName() {
  return (state.profile && state.profile.fullName) || (state.user && state.user.displayName) || "Student";
}
