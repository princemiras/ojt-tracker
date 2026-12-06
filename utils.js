/* =====================================================================
   js/utils.js  —  small helpers shared by every page
   ===================================================================== */
import { parseYMD, ymd, toMinutes, hoursDecimal } from "./calc.js";

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/** Escapes text so user input can never inject HTML. ALWAYS use it in templates. */
export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const todayStr = () => ymd(new Date());

/** "2026-12-06" -> "Dec 6, 2026" */
export function fmtDate(dateStr) {
  if (!dateStr) return "—";
  return parseYMD(dateStr).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

/** "2026-12-06" -> "Dec 6" */
export function fmtShort(dateStr) {
  return parseYMD(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** 475 minutes -> "7.92"  (decimal hours with thousands separators) */
export function fmtHrs(minutes) {
  return hoursDecimal(minutes).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** "2026-12-06" -> "Sunday, December 6, 2026" */
export function fmtDateLong(dateStr) {
  if (!dateStr) return "—";
  return parseYMD(dateStr).toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** "2026-12-06" -> "Sun" */
export function fmtWeekday(dateStr) {
  return parseYMD(dateStr).toLocaleDateString("en-US", { weekday: "short" });
}

/** "2026-12" -> "December 2026" */
export function fmtMonth(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

/** "17:05" -> "5:05 PM"; empty -> "—" */
export function fmt12(hhmm) {
  const m = toMinutes(hhmm);
  if (m === null) return "—";
  const h = Math.floor(m / 60);
  const min = String(m % 60).padStart(2, "0");
  return `${((h + 11) % 12) + 1}:${min} ${h < 12 ? "AM" : "PM"}`;
}

/** Current local time as "HH:MM" */
export function nowHHMM() {
  const d = new Date();
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

export function fmtBytes(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

export function debounce(fn, ms = 200) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/** Event delegation: one listener on a parent handles clicks on children. */
export function delegate(root, type, selector, handler) {
  root.addEventListener(type, (event) => {
    const target = event.target.closest(selector);
    if (target && root.contains(target)) handler(event, target);
  });
}

export function pluralize(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Downloads text as a file (used for CSV export). */
export function downloadText(filename, text, mime = "text/csv;charset=utf-8") {
  const blob = new Blob(["﻿" + text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Friendly messages for Firebase error codes. */
export function friendlyError(err) {
  const code = err && err.code ? String(err.code) : "";
  const map = {
    "auth/invalid-email": "That email address is not valid.",
    "auth/user-disabled": "This account has been disabled.",
    "auth/user-not-found": "No account was found with that email.",
    "auth/wrong-password": "Incorrect email or password.",
    "auth/invalid-credential": "Incorrect email or password.",
    "auth/invalid-login-credentials": "Incorrect email or password.",
    "auth/email-already-in-use": "An account with this email already exists. Try logging in.",
    "auth/weak-password": "Password is too weak. Use at least 6 characters.",
    "auth/network-request-failed": "Network problem. Check your internet connection.",
    "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
    "auth/requires-recent-login": "Please log out and log in again, then retry.",
    "permission-denied": "Permission denied. Check that your Firestore/Storage rules are published.",
    "storage/unauthorized": "Upload not allowed. Check your Storage rules (or switch USE_FIREBASE_STORAGE to false).",
    "storage/unknown": "Storage error. Firebase Storage needs the Blaze plan; see the README for the free fallback.",
    unavailable: "Cannot reach Firebase right now. Check your connection.",
  };
  if (map[code]) return map[code];
  if (err && err.message && !code) return err.message;
  return err && err.message ? err.message : "Something went wrong. Please try again.";
}

/* ---------- theme (light / dark) ---------- */
export function applySavedTheme() {
  let theme = null;
  try {
    theme = localStorage.getItem("ojt-theme");
  } catch (e) {
    /* storage may be blocked */
  }
  if (!theme) theme = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  return theme;
}

export function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("ojt-theme", next);
  } catch (e) {
    /* ignore */
  }
  return next;
}
