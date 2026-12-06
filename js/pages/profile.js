/* =====================================================================
   js/pages/profile.js  —  My Profile
   ===================================================================== */
import { state } from "../store.js";
import { esc, friendlyError, toggleTheme } from "../utils.js";
import { icon } from "../icons.js";
import { toast } from "../ui.js";
import * as dbApi from "../db.js";
import { auth, updateProfile, updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "../firebase.js";

function render() {
  const p = state.profile || {};
  const input = (label, name, value, extra = "") =>
    `<div class="field"><label for="pf-${name}">${label}</label><input id="pf-${name}" name="${name}" value="${esc(value || "")}" ${extra} /></div>`;
  const dark = document.documentElement.dataset.theme === "dark";

  return `
    <section class="page-head"><div><h2>My Profile</h2><p class="muted">Your student information and account.</p></div></section>

    <form class="form card form-card" data-profile novalidate>
      <h3>Student information</h3>
      ${input("Complete name", "fullName", p.fullName, 'required autocomplete="name"')}
      <div class="field-row">
        ${input("Student ID", "studentId", p.studentId, "required")}
        <div class="field"><label>Email address</label><input value="${esc(state.user.email)}" disabled /></div>
      </div>
      ${input("School", "school", p.school, "required")}
      ${input("Course / Program", "course", p.course, "required")}
      ${input("OJT company / establishment", "company", p.company, "required")}
      <p class="form-error" data-error role="alert" hidden></p>
      <div class="form-actions"><button type="submit" class="btn btn-primary" data-submit>${icon("check", 18)} <span>Save profile</span></button></div>
    </form>

    <section class="card form-card">
      <h3>Appearance</h3>
      <label class="toggle"><input type="checkbox" data-dark ${dark ? "checked" : ""} />
        <span><strong>Dark mode</strong><small>Easier on the eyes at night. Remembered on this device.</small></span></label>
    </section>

    <form class="form card form-card" data-password novalidate autocomplete="off">
      <h3>Change password</h3>
      <div class="field"><label for="pw-current">Current password</label><input id="pw-current" type="password" name="current" autocomplete="current-password" /></div>
      <div class="field-row">
        <div class="field"><label for="pw-new">New password</label><input id="pw-new" type="password" name="next" minlength="8" autocomplete="new-password" /></div>
        <div class="field"><label for="pw-confirm">Confirm new password</label><input id="pw-confirm" type="password" name="confirm" autocomplete="new-password" /></div>
      </div>
      <p class="form-error" data-pw-error role="alert" hidden></p>
      <div class="form-actions"><button type="submit" class="btn btn-ghost" data-pw-submit>Update password</button></div>
    </form>`;
}

export default {
  title: "My Profile",
  render,
  refresh() {
    /* leave the forms alone while the student is typing */
  },
  mount(root) {
    const form = root.querySelector("[data-profile]");
    const err = root.querySelector("[data-error]");
    const btn = root.querySelector("[data-submit]");

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(form).entries());
      for (const k of ["fullName", "studentId", "school", "course", "company"]) v[k] = String(v[k] || "").trim();
      if (Object.values(v).some((x) => !x)) {
        err.textContent = "Please fill in every field.";
        err.hidden = false;
        return;
      }
      err.hidden = true;
      btn.disabled = true;
      try {
        await dbApi.saveProfile(state.user.uid, v);
        if (auth.currentUser && auth.currentUser.displayName !== v.fullName) {
          await updateProfile(auth.currentUser, { displayName: v.fullName });
        }
        toast("Profile saved.", "success");
      } catch (ex) {
        err.textContent = friendlyError(ex);
        err.hidden = false;
      } finally {
        btn.disabled = false;
      }
    });

    root.querySelector("[data-dark]").addEventListener("change", () => {
      toggleTheme();
      document.dispatchEvent(new CustomEvent("theme-changed"));
    });

    const pwForm = root.querySelector("[data-password]");
    const pwErr = root.querySelector("[data-pw-error]");
    pwForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const { current, next, confirm } = Object.fromEntries(new FormData(pwForm).entries());
      const fail = (m) => {
        pwErr.textContent = m;
        pwErr.hidden = false;
      };
      if (!current) return fail("Enter your current password.");
      if (!next || next.length < 8) return fail("The new password must be at least 8 characters.");
      if (next !== confirm) return fail("The new passwords do not match.");
      pwErr.hidden = true;
      try {
        const cred = EmailAuthProvider.credential(state.user.email, current);
        await reauthenticateWithCredential(auth.currentUser, cred);
        await updatePassword(auth.currentUser, next);
        pwForm.reset();
        toast("Password updated.", "success");
      } catch (ex) {
        fail(friendlyError(ex));
      }
    });
  },
};
