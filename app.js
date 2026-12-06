/* =====================================================================
   js/app.js  —  the app shell: login guard, navigation, page router
   ===================================================================== */
import { auth, onAuthStateChanged, signOut } from "./firebase.js";
import { isFirebaseConfigured } from "./firebase-config.js";
import { state, update, subscribe, markLoaded, isReady, displayName } from "./store.js";
import { normalizeSettings } from "./calc.js";
import * as dbApi from "./db.js";
import { applySavedTheme, toggleTheme, esc, friendlyError } from "./utils.js";
import { icon } from "./icons.js";
import { confirmDialog, toast } from "./ui.js";

import dashboard from "./pages/dashboard.js";
import attendance from "./pages/attendance.js";
import addAttendance from "./pages/addAttendance.js";
import previous from "./pages/previous.js";
import uploads from "./pages/uploads.js";
import history from "./pages/history.js";
import reports from "./pages/reports.js";
import settings from "./pages/settings.js";
import profile from "./pages/profile.js";

applySavedTheme();

const PAGES = { dashboard, attendance, add: addAttendance, previous, uploads, history, reports, settings, profile };

const NAV = [
  ["dashboard", "Dashboard", "home"],
  ["attendance", "My Attendance", "clock"],
  ["add", "Add Attendance", "plus-circle"],
  ["previous", "Previous OJT Records", "book"],
  ["uploads", "Logbook / DTR Uploads", "image"],
  ["history", "Attendance History", "list"],
  ["reports", "Reports", "chart"],
  ["settings", "OJT Settings", "sliders"],
  ["profile", "My Profile", "user"],
  ["logout", "Logout", "logout"],
];

const $ = (id) => document.getElementById(id);
let stopListening = null;
let current = null; // { page, params }
let booted = false;

/* ------------------------------ boot screen ------------------------------ */
function bootMessage(html) {
  $("boot").innerHTML = html;
  $("boot").hidden = false;
}

if (!isFirebaseConfigured()) {
  bootMessage(`<div class="boot-card"><h2>Firebase is not connected yet</h2>
    <p>Open <code>js/firebase-config.js</code> and paste your Firebase web app settings. See the README, Step 3.</p></div>`);
} else {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      location.replace("index.html");
      return;
    }
    update({ user });
    try {
      await dbApi.ensureAccountDocs(user);
    } catch (err) {
      return fatal(err);
    }
    startListening(user.uid);
  });
}

function fatal(err) {
  const denied = err && (err.code === "permission-denied" || /permission/i.test(err.message || ""));
  bootMessage(`<div class="boot-card"><h2>Could not load your data</h2>
    <p>${esc(friendlyError(err))}</p>
    ${denied ? "<p>Make sure you published <code>firestore.rules</code> in the Firebase console (README, Step 6).</p>" : ""}
    <button class="btn btn-primary" onclick="location.reload()">Try again</button></div>`);
}

function startListening(uid) {
  if (stopListening) stopListening();
  const done = (key) => {
    markLoaded(key);
    if (isReady() && !booted) bootApp();
  };
  stopListening = dbApi.listenAll(uid, {
    onError: fatal,
    profile: (p) => {
      update({ profile: p });
      done("profile");
    },
    settings: (s) => {
      update({ settings: normalizeSettings(s) });
      done("settings");
    },
    daily: (list) => {
      update({ daily: list });
      done("daily");
    },
    previous: (list) => {
      update({ previous: list });
      done("previous");
    },
    uploads: (list) => {
      update({ uploads: list });
      done("uploads");
    },
  });
}

/* ------------------------------ shell ------------------------------ */
function buildShell() {
  const items = NAV.map(
    ([id, label, ic]) =>
      `<a href="#/${id}" class="nav-item ${id === "logout" ? "nav-logout" : ""}" data-nav="${id}">${icon(ic, 20)}<span>${label}</span></a>`
  ).join("");
  $("sidebar").innerHTML = `
    <div class="brand">${icon("clock", 26)}<div><strong>OJT Tracker</strong><small>Hours Monitoring</small></div></div>
    <nav class="nav" aria-label="Main navigation">${items}</nav>
    <div class="side-user"><span class="avatar" data-avatar></span><div><strong data-name></strong><small data-company></small></div></div>`;

  $("bottom-nav").innerHTML = `
    <a href="#/dashboard" data-nav="dashboard">${icon("home", 22)}<span>Home</span></a>
    <a href="#/attendance" data-nav="attendance">${icon("clock", 22)}<span>Attendance</span></a>
    <a href="#/add" class="fab" data-nav="add" aria-label="Add attendance">${icon("plus", 26)}</a>
    <a href="#/history" data-nav="history">${icon("list", 22)}<span>History</span></a>
    <button type="button" data-more>${icon("menu", 22)}<span>More</span></button>`;

  $("sidebar").addEventListener("click", (e) => {
    const a = e.target.closest("[data-nav]");
    if (!a) return;
    if (a.dataset.nav === "logout") {
      e.preventDefault();
      closeDrawer();
      logout();
    } else closeDrawer();
  });
  $("bottom-nav").querySelector("[data-more]").addEventListener("click", openDrawer);
  $("menu-btn").addEventListener("click", openDrawer);
  $("scrim").addEventListener("click", closeDrawer);
  $("theme-btn").addEventListener("click", () => {
    toggleTheme();
    syncThemeIcon();
  });
  document.addEventListener("theme-changed", syncThemeIcon);
  syncThemeIcon();
}

function syncThemeIcon() {
  $("theme-btn").innerHTML = icon(document.documentElement.dataset.theme === "dark" ? "sun" : "moon", 20);
}
function openDrawer() {
  $("sidebar").classList.add("open");
  $("scrim").classList.add("show");
}
function closeDrawer() {
  $("sidebar").classList.remove("open");
  $("scrim").classList.remove("show");
}

async function logout() {
  const ok = await confirmDialog({
    title: "Log out?",
    message: "You will need to log in again to see your records.",
    confirmText: "Log out",
  });
  if (!ok) return;
  if (stopListening) stopListening();
  try {
    await signOut(auth);
  } catch (err) {
    toast(friendlyError(err), "error");
  }
  location.replace("index.html");
}

function syncUserChip() {
  const name = displayName();
  document.querySelector("[data-name]").textContent = name;
  document.querySelector("[data-company]").textContent = (state.profile && state.profile.company) || state.user.email;
  document.querySelector("[data-avatar]").textContent = name.trim().charAt(0).toUpperCase() || "?";
}

/* ------------------------------ router ------------------------------ */
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  return { id: PAGES[path] ? path : path === "logout" ? "logout" : "dashboard", params: new URLSearchParams(query) };
}

/** Draws the current page into a brand-new container (old listeners go away with the old one). */
function mountPage() {
  const view = $("view");
  const root = document.createElement("div");
  root.className = "page";
  root.innerHTML = current.page.render({ params: current.params });
  view.replaceChildren(root);
  current.root = root;
  current.page.mount(root, { params: current.params });
}

function route() {
  const { id, params } = parseHash();
  if (id === "logout") {
    history_back();
    logout();
    return;
  }
  if (current && current.page.destroy) current.page.destroy();
  current = { id, page: PAGES[id], params, root: null };
  mountPage();
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === id));
  $("page-title").textContent = current.page.title;
  document.title = `${current.page.title} · OJT Tracker`;
  window.scrollTo(0, 0);
}

function history_back() {
  location.hash = current ? `#/${current.id}` : "#/dashboard";
}

let queued = false;
function onStateChange() {
  if (!booted || queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    if (!current) return;
    syncUserChip();
    // pages with a refresh() update only their lists; the others are redrawn
    if (current.page.refresh) current.page.refresh(current.root, { params: current.params });
    else mountPage();
  });
}

function bootApp() {
  booted = true;
  $("boot").hidden = true;
  $("app").hidden = false;
  buildShell();
  syncUserChip();
  subscribe(onStateChange);
  window.addEventListener("hashchange", route);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) update({}); // new day? recalculate "today" logic
  });
  route();
}
