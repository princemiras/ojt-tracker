/* =====================================================================
   js/pages/settings.js  —  OJT Settings
   Changing and saving settings recalculates EVERY total, because every
   record is calculated live from these settings (see calc.js / store.js).
   ===================================================================== */
import { state } from "../store.js";
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  expectedDailyMinutes,
  toMinutes,
  isValidYMD,
  fmtDuration,
} from "../calc.js";
import { esc, fmtDate, friendlyError, delegate } from "../utils.js";
import { icon } from "../icons.js";
import { toast, confirmDialog } from "../ui.js";
import * as dbApi from "../db.js";

const DAYS = [
  [1, "Mon"],
  [2, "Tue"],
  [3, "Wed"],
  [4, "Thu"],
  [5, "Fri"],
  [6, "Sat"],
  [0, "Sun"],
];

let holidays = []; // working copy while the page is open

function holidayList() {
  if (!holidays.length) return `<li class="muted">No holidays added.</li>`;
  return holidays
    .map(
      (h, i) => `
      <li><div><strong>${esc(fmtDate(h.date))}</strong> <span class="muted">${esc(h.name || "Non-working day")}</span></div>
        <button type="button" class="icon-btn danger" data-remove-holiday="${i}" aria-label="Remove holiday">${icon("trash", 16)}</button></li>`
    )
    .join("");
}

function render() {
  const s = state.settings;
  holidays = s.holidays.map((h) => ({ ...h }));
  const field = (label, name, type, value, extra = "") =>
    `<div class="field"><label for="st-${name}">${label}</label><input id="st-${name}" name="${name}" type="${type}" value="${esc(value)}" ${extra} /></div>`;

  return `
    <section class="page-head">
      <div><h2>OJT Settings</h2><p class="muted">Match these to your company's schedule. Every total recalculates when you save.</p></div>
    </section>

    <form class="form" data-form novalidate>
      <section class="card form-card">
        <h3>OJT requirement</h3>
        <div class="field-row">
          ${field("Required OJT hours", "requiredHours", "number", s.requiredHours, 'min="1" step="any" inputmode="decimal" required')}
          ${field("OJT start date", "startDate", "date", s.startDate)}
        </div>
        ${field("Supervisor name", "supervisorName", "text", s.supervisorName, 'maxlength="80"')}
      </section>

      <section class="card form-card">
        <h3>Duty schedule</h3>
        <div class="field-row">
          ${field("Official time in", "officialTimeIn", "time", s.officialTimeIn, "required")}
          ${field("Official time out", "officialTimeOut", "time", s.officialTimeOut, "required")}
        </div>
        <div class="field-row">
          ${field("Grace period until", "graceUntil", "time", s.graceUntil, "required")}
          ${field("Count as Half Day at or below (hours)", "halfDayMaxHours", "number", s.halfDayMaxHours, 'min="0" step="0.25" inputmode="decimal"')}
        </div>
        <small class="field-help">Late starts the minute <em>after</em> the grace time. With the defaults, 8:04 AM is on time and 8:05 AM is 1 h 5 m late.</small>
        <div class="field-row">
          ${field("Lunch break starts", "lunchStart", "time", s.lunchStart, "required")}
          ${field("Lunch break ends", "lunchEnd", "time", s.lunchEnd, "required")}
        </div>
        <small class="field-help">Lunch is unpaid. Only the part of lunch that falls between your time in and time out is deducted. Set both to the same time for no lunch break.</small>

        <div class="field">
          <label>Regular working days</label>
          <div class="day-picker">${DAYS.map(
            ([n, label]) =>
              `<label class="day-chip"><input type="checkbox" name="workingDays" value="${n}" ${s.workingDays.includes(n) ? "checked" : ""} /><span>${label}</span></label>`
          ).join("")}</div>
        </div>

        <div class="toggle-list">
          <label class="toggle"><input type="checkbox" name="countEarlyArrival" ${s.countEarlyArrival ? "checked" : ""} />
            <span><strong>Credit time before the official time in</strong><small>Off: credit starts at the official time in, even if you arrive earlier.</small></span></label>
          <label class="toggle"><input type="checkbox" name="countOvertime" ${s.countOvertime ? "checked" : ""} />
            <span><strong>Credit overtime after the official time out</strong><small>Off: credit stops at the official time out. Turn on if your school accepts overtime.</small></span></label>
        </div>
        <div class="note note-info" data-daily-note></div>
      </section>

      <section class="card form-card">
        <h3>Holidays &amp; non-working days</h3>
        <p class="muted">These dates are skipped when estimating your completion date.</p>
        <div class="field-row holiday-add">
          <div class="field"><label for="hol-date">Date</label><input type="date" id="hol-date" /></div>
          <div class="field grow"><label for="hol-name">Name <span class="muted">(optional)</span></label><input type="text" id="hol-name" maxlength="80" placeholder="e.g. Bonifacio Day" /></div>
          <button type="button" class="btn btn-ghost" data-add-holiday>${icon("plus", 18)} Add</button>
        </div>
        <ul class="plain-list holiday-list" data-holidays>${holidayList()}</ul>
      </section>

      <p class="form-error" data-error role="alert" hidden></p>
      <div class="form-actions sticky-actions">
        <button type="button" class="btn btn-ghost" data-reset>Reset to defaults</button>
        <button type="submit" class="btn btn-primary btn-lg" data-submit>${icon("check", 18)} <span>Save settings</span></button>
      </div>
    </form>`;
}

function readForm(form) {
  const f = new FormData(form);
  return {
    requiredHours: Number(f.get("requiredHours")),
    startDate: String(f.get("startDate") || ""),
    supervisorName: String(f.get("supervisorName") || "").trim(),
    officialTimeIn: String(f.get("officialTimeIn") || ""),
    officialTimeOut: String(f.get("officialTimeOut") || ""),
    graceUntil: String(f.get("graceUntil") || ""),
    lunchStart: String(f.get("lunchStart") || ""),
    lunchEnd: String(f.get("lunchEnd") || ""),
    halfDayMaxHours: Number(f.get("halfDayMaxHours")),
    workingDays: f.getAll("workingDays").map(Number),
    countEarlyArrival: f.get("countEarlyArrival") === "on",
    countOvertime: f.get("countOvertime") === "on",
    holidays,
  };
}

function validate(v) {
  if (!(v.requiredHours > 0)) return "Required OJT hours must be greater than zero.";
  if (v.startDate && !isValidYMD(v.startDate)) return "The OJT start date is not valid.";
  for (const key of ["officialTimeIn", "officialTimeOut", "graceUntil", "lunchStart", "lunchEnd"]) {
    if (toMinutes(v[key]) === null) return "Please fill in all schedule times.";
  }
  const a = toMinutes(v.officialTimeIn);
  const b = toMinutes(v.officialTimeOut);
  if (b <= a) return "The official time out must be later than the official time in.";
  if (toMinutes(v.graceUntil) < a) return "The grace period cannot end before the official time in.";
  if (toMinutes(v.lunchEnd) < toMinutes(v.lunchStart)) return "Lunch must end after it starts.";
  if (!(v.halfDayMaxHours >= 0)) return "Half Day hours must be zero or more.";
  if (v.workingDays.length === 0) return "Pick at least one working day.";
  return "";
}

export default {
  title: "OJT Settings",
  render,
  refresh() {
    /* intentionally empty: do not overwrite what the student is typing */
  },
  mount(root) {
    const form = root.querySelector("[data-form]");
    const errorEl = root.querySelector("[data-error]");
    const note = root.querySelector("[data-daily-note]");
    const list = root.querySelector("[data-holidays]");
    const submit = root.querySelector("[data-submit]");

    const showError = (m) => {
      errorEl.textContent = m || "";
      errorEl.hidden = !m;
    };

    function updateNote() {
      const v = normalizeSettings(readForm(form));
      const daily = expectedDailyMinutes(v);
      note.innerHTML = `${icon("info", 18)}<span>A full on-time day is worth <strong>${fmtDuration(daily)}</strong> of credited hours. This number drives your estimated remaining duty days.</span>`;
    }
    form.addEventListener("input", () => {
      showError("");
      updateNote();
    });
    updateNote();

    delegate(root, "click", "[data-add-holiday]", () => {
      const date = root.querySelector("#hol-date").value;
      const name = root.querySelector("#hol-name").value.trim();
      if (!isValidYMD(date)) return showError("Choose a date for the holiday.");
      if (holidays.some((h) => h.date === date)) return showError("That date is already in the list.");
      holidays.push({ date, name });
      holidays.sort((a, b) => a.date.localeCompare(b.date));
      list.innerHTML = holidayList();
      root.querySelector("#hol-date").value = "";
      root.querySelector("#hol-name").value = "";
      showError("");
    });
    delegate(root, "click", "[data-remove-holiday]", (e, btn) => {
      holidays.splice(Number(btn.dataset.removeHoliday), 1);
      list.innerHTML = holidayList();
    });

    delegate(root, "click", "[data-reset]", async () => {
      const ok = await confirmDialog({
        title: "Reset to defaults?",
        message: "The form will be filled with the default schedule (7:00 AM – 5:00 PM, 486 hours). Nothing changes until you press Save settings.",
        confirmText: "Reset form",
      });
      if (!ok) return;
      const d = DEFAULT_SETTINGS;
      for (const key of ["requiredHours", "startDate", "supervisorName", "officialTimeIn", "officialTimeOut", "graceUntil", "lunchStart", "lunchEnd", "halfDayMaxHours"]) {
        form.elements[key].value = d[key];
      }
      form.querySelectorAll('[name="workingDays"]').forEach((c) => (c.checked = d.workingDays.includes(Number(c.value))));
      form.elements.countEarlyArrival.checked = d.countEarlyArrival;
      form.elements.countOvertime.checked = d.countOvertime;
      updateNote();
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = readForm(form);
      const problem = validate(v);
      if (problem) return showError(problem);
      submit.disabled = true;
      submit.classList.add("loading");
      try {
        await dbApi.saveSettings(state.user.uid, normalizeSettings(v));
        toast("Settings saved. All totals were recalculated.", "success");
      } catch (err) {
        showError(friendlyError(err));
      } finally {
        submit.disabled = false;
        submit.classList.remove("loading");
      }
    });
  },
};
