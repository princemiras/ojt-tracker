/* =====================================================================
   js/auth.js  —  login, registration and forgot-password (index.html)
   ===================================================================== */
import {
  auth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  onAuthStateChanged,
} from "./firebase.js";
import { isFirebaseConfigured } from "./firebase-config.js";
import { createAccountDocs } from "./db.js";
import { applySavedTheme, friendlyError } from "./utils.js";
import { icon } from "./icons.js";

applySavedTheme();
document.getElementById("logo").innerHTML = icon("clock", 34);

const $ = (sel) => document.querySelector(sel);
const panels = {
  login: $("#login-form"),
  register: $("#register-form"),
  forgot: $("#forgot-form"),
};
let registering = false; // stops the auto-redirect until the new account's documents are saved

if (!isFirebaseConfigured()) $("#setup-banner").hidden = false;

function show(name) {
  Object.entries(panels).forEach(([key, el]) => (el.hidden = key !== name));
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  document.querySelector(".tabs").hidden = name === "forgot";
}
document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => show(t.dataset.tab)));
$("[data-forgot]").addEventListener("click", () => show("forgot"));
$("[data-back]").addEventListener("click", () => show("login"));

document.querySelectorAll("[data-toggle-pw]").forEach((btn) =>
  btn.addEventListener("click", () => {
    const input = document.getElementById(btn.dataset.togglePw);
    const hidden = input.type === "password";
    input.type = hidden ? "text" : "password";
    btn.textContent = hidden ? "Hide" : "Show";
  })
);

function helpers(form) {
  const err = form.querySelector("[data-error]");
  const btn = form.querySelector("[data-submit]");
  const label = btn.textContent;
  return {
    error(msg) {
      err.textContent = msg || "";
      err.hidden = !msg;
    },
    busy(on) {
      btn.disabled = on;
      btn.classList.toggle("loading", on);
      btn.textContent = on ? "Please wait…" : label;
    },
  };
}

// already logged in? go straight to the app
onAuthStateChanged(auth, (user) => {
  if (user && !registering) location.replace("app.html");
});

/* LOGIN */
panels.login.addEventListener("submit", async (e) => {
  e.preventDefault();
  const h = helpers(panels.login);
  const email = panels.login.email.value.trim();
  const password = panels.login.password.value;
  if (!email || !password) return h.error("Enter your email and password.");
  h.error("");
  h.busy(true);
  try {
    await signInWithEmailAndPassword(auth, email, password);
    location.replace("app.html");
  } catch (err) {
    h.error(friendlyError(err));
    h.busy(false);
  }
});

/* REGISTER */
panels.register.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = panels.register;
  const h = helpers(f);
  const v = Object.fromEntries(new FormData(f).entries());
  for (const k of ["fullName", "studentId", "email", "school", "course", "company"]) v[k] = String(v[k] || "").trim();

  if (Object.entries(v).some(([k, x]) => k !== "password" && k !== "confirm" && !x)) return h.error("Please fill in every field.");
  const hours = Number(v.requiredHours);
  if (!(hours > 0)) return h.error("Required OJT hours must be greater than zero.");
  if (v.password.length < 8) return h.error("Password must be at least 8 characters.");
  if (v.password !== v.confirm) return h.error("Passwords do not match.");

  h.error("");
  h.busy(true);
  registering = true;
  try {
    const cred = await createUserWithEmailAndPassword(auth, v.email, v.password);
    await updateProfile(cred.user, { displayName: v.fullName });
    try {
      await createAccountDocs(
        cred.user.uid,
        v.email,
        { fullName: v.fullName, studentId: v.studentId, school: v.school, course: v.course, company: v.company },
        hours
      );
    } catch (docErr) {
      // The app will try to create these again on load and show a clear message if it still fails.
      console.error("Could not save profile documents yet:", docErr);
    }
    location.replace("app.html");
  } catch (err) {
    registering = false;
    h.error(friendlyError(err));
    h.busy(false);
  }
});

/* FORGOT PASSWORD */
panels.forgot.addEventListener("submit", async (e) => {
  e.preventDefault();
  const h = helpers(panels.forgot);
  const ok = panels.forgot.querySelector("[data-success]");
  const email = panels.forgot.email.value.trim();
  ok.hidden = true;
  if (!email) return h.error("Enter your email address.");
  h.error("");
  h.busy(true);
  try {
    await sendPasswordResetEmail(auth, email);
    ok.textContent = "If an account exists for that email, a reset link is on its way. Check your inbox and spam folder.";
    ok.hidden = false;
  } catch (err) {
    h.error(friendlyError(err));
  }
  h.busy(false);
});
