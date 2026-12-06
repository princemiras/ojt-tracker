/* =====================================================================
   js/recordForm.js  —  the attendance form used EVERYWHERE
   ---------------------------------------------------------------------
   Used by: Add Attendance, Previous OJT Records, and the Edit pop-up.
   kind = "daily"    -> saved in the "attendance" collection
   kind = "previous" -> saved in the "previousRecords" collection
   The live preview uses the same calculation engine as the dashboard.
   ===================================================================== */
import { state, findRecordByDate } from "./store.js";
import {
  STATUSES,
  computeRecord,
  isHoliday,
  isWorkingDay,
  isValidYMD,
  toMinutes,
  fmtDuration,
  hoursDecimal,
  parseYMD,
  addDays,
  ymd,
} from "./calc.js";
import { esc, todayStr, fmtDate, fmtDateLong, fmt12, friendlyError } from "./utils.js";
import { icon } from "./icons.js";
import * as dbApi from "./db.js";
import { toast, openModal, statusBadge, evidenceThumbs, bindEvidenceClicks } from "./ui.js";

const SOURCE_LABEL = { daily: "daily attendance", previous: "previous OJT" };

function formHtml(kind) {
  const statusOptions = [
    `<option value="auto">Auto-detect (recommended)</option>`,
    ...STATUSES.map((s) => `<option value="${s}">${s}</option>`),
  ].join("");
  return `
    <form class="form" novalidate>
      <div class="field">
        <label for="rf-date">Date</label>
        <input type="date" id="rf-date" name="date" required max="${todayStr()}" />
      </div>

      <div class="field-row">
        <div class="field">
          <label for="rf-in">Time In</label>
          <input type="time" id="rf-in" name="timeIn" />
        </div>
        <div class="field">
          <label for="rf-out">Time Out</label>
          <input type="time" id="rf-out" name="timeOut" />
        </div>
      </div>
      <div class="inline-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-fill-official>${icon("zap", 16)} Use official schedule</button>
      </div>

      <div class="field">
        <label for="rf-status">Attendance status</label>
        <select id="rf-status" name="statusMode">${statusOptions}</select>
        <small>Auto-detect decides Present, Late or Half Day from the times. Choose Absent for a day without duty.</small>
      </div>

      <div class="field">
        <label for="rf-remarks">Remarks <span class="muted">(optional)</span></label>
        <textarea id="rf-remarks" name="remarks" rows="2" maxlength="500" placeholder="e.g. Overtime approved, rainy day, field work"></textarea>
      </div>

      <div class="preview" data-preview aria-live="polite"></div>

      <div class="evidence-panel" data-evidence-panel></div>

      <p class="form-error" data-error role="alert" hidden></p>
      <div class="form-actions">
        <button type="button" class="btn btn-ghost" data-cancel hidden>Cancel</button>
        <button type="submit" class="btn btn-primary btn-lg" data-submit>${icon("check", 18)} <span>Save record</span></button>
      </div>
    </form>`;
}

function readValues(form) {
  const f = new FormData(form);
  return {
    date: String(f.get("date") || ""),
    timeIn: String(f.get("timeIn") || ""),
    timeOut: String(f.get("timeOut") || ""),
    statusMode: String(f.get("statusMode") || "auto"),
    remarks: String(f.get("remarks") || "").trim(),
  };
}

/**
 * Builds the form inside `container`.
 * options: { kind, record, defaultDate, submitLabel, onSaved(saved), onCancel() }
 * returns { refresh(), setDate(date) }
 */
export function mountRecordForm(container, options) {
  const { kind, record = null, defaultDate = "", submitLabel, onSaved, onCancel } = options;
  container.innerHTML = formHtml(kind);

  const form = container.querySelector("form");
  const preview = container.querySelector("[data-preview]");
  const errorEl = container.querySelector("[data-error]");
  const submitBtn = container.querySelector("[data-submit]");
  const cancelBtn = container.querySelector("[data-cancel]");
  const evidencePanel = container.querySelector("[data-evidence-panel]");
  let saving = false;
  let blockedByDuplicate = false;

  if (submitLabel) submitBtn.querySelector("span").textContent = submitLabel;
  if (onCancel) {
    cancelBtn.hidden = false;
    cancelBtn.addEventListener("click", onCancel);
  }
  bindEvidenceClicks(container);

  // initial values
  form.date.value = record ? record.date : defaultDate || "";
  form.timeIn.value = record ? record.timeIn || "" : "";
  form.timeOut.value = record ? record.timeOut || "" : "";
  form.statusMode.value = record ? record.statusMode || "auto" : "auto";
  form.remarks.value = record ? record.remarks || "" : "";

  function showError(message) {
    errorEl.textContent = message || "";
    errorEl.hidden = !message;
  }

  function refresh() {
    const v = readValues(form);
    const s = state.settings;
    const notes = [];
    blockedByDuplicate = false;

    // Duplicate date check
    if (isValidYMD(v.date)) {
      const existing = findRecordByDate(v.date);
      if (existing && !(record && existing.id === record.id)) {
        blockedByDuplicate = true;
        notes.push(
          `<div class="note note-danger">${icon("alert", 18)}<span>A ${SOURCE_LABEL[existing.source]} record already exists for ${esc(
            fmtDate(v.date)
          )}. Edit that record in Attendance History instead of adding another.</span></div>`
        );
      }
      const holiday = isHoliday(v.date, s);
      if (holiday) {
        notes.push(
          `<div class="note note-warn">${icon("flag", 18)}<span>${esc(fmtDate(v.date))} is a holiday${
            holiday.name ? " (" + esc(holiday.name) + ")" : ""
          }. Only record it if you really reported for duty.</span></div>`
        );
      } else if (!isWorkingDay(v.date, s)) {
        notes.push(
          `<div class="note note-warn">${icon("info", 18)}<span>${esc(
            fmtDateLong(v.date).split(",")[0]
          )} is not one of your regular working days.</span></div>`
        );
      }
    }

    // Live calculation
    const calc = computeRecord(v, s);
    const showCalc = v.statusMode === "Absent" || v.timeIn || v.timeOut;
    let body = "";
    if (showCalc) {
      body = `
        <div class="preview-grid">
          <div><span>Status</span><strong>${statusBadge(calc.status)}</strong></div>
          <div><span>Late</span><strong>${calc.lateMinutes > 0 ? fmtDuration(calc.lateMinutes) : "None"}</strong></div>
          <div><span>Rendered</span><strong>${calc.counted ? fmtDuration(calc.renderedMinutes) : "0 h"}</strong>${
            calc.counted ? `<em>${hoursDecimal(calc.renderedMinutes)} h</em>` : ""
          }</div>
          <div><span>Counted?</span><strong>${calc.counted ? "Yes" : "No"}</strong></div>
        </div>
        ${calc.issues.map((i) => `<p class="issue">${icon("alert", 14)} ${esc(i)}</p>`).join("")}`;
    } else {
      body = `<p class="muted">Enter your Time In and Time Out to see the late deduction and credited hours.</p>`;
    }
    preview.innerHTML = `<h4>Live calculation</h4>${body}${notes.join("")}`;

    // Logbook pictures that cover the chosen date
    if (isValidYMD(v.date)) {
      evidencePanel.hidden = false;
      const thumbs = evidenceThumbs(v.date, { size: "lg" });
      evidencePanel.innerHTML = thumbs.includes("muted")
        ? `<h4>Logbook pictures for this date</h4><p class="muted">None yet. Upload pages from your logbook in <a href="#/uploads">Logbook / DTR Uploads</a> so you can read them while you type.</p>`
        : `<h4>Logbook pictures for this date</h4>${thumbs}<p class="muted small">Tap to open the picture and copy the times into the form.</p>`;
    } else {
      evidencePanel.hidden = true;
    }

    submitBtn.disabled = saving || blockedByDuplicate;
  }

  form.addEventListener("input", () => {
    showError("");
    refresh();
  });
  form.addEventListener("change", refresh);

  container.querySelector("[data-fill-official]").addEventListener("click", () => {
    form.timeIn.value = state.settings.officialTimeIn;
    form.timeOut.value = state.settings.officialTimeOut;
    if (form.statusMode.value === "Absent") form.statusMode.value = "auto";
    showError("");
    refresh();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (saving) return;
    const v = readValues(form);
    showError("");

    if (!isValidYMD(v.date)) return showError("Please choose a valid date.");
    if (v.date > todayStr()) return showError("The date cannot be in the future.");

    if (v.statusMode === "Absent") {
      v.timeIn = "";
      v.timeOut = "";
    } else {
      if (!v.timeIn && !v.timeOut) return showError("Enter a Time In (and Time Out), or choose the Absent status.");
      const a = toMinutes(v.timeIn);
      const b = toMinutes(v.timeOut);
      if (v.timeIn && a === null) return showError("Time In is not a valid time.");
      if (v.timeOut && b === null) return showError("Time Out is not a valid time.");
      if (a !== null && b !== null && b <= a) return showError("Time Out must be later than Time In.");
    }

    const calc = computeRecord(v, state.settings);
    if (blockedByDuplicate) return showError("A record for this date already exists.");

    saving = true;
    submitBtn.disabled = true;
    submitBtn.classList.add("loading");
    try {
      await dbApi.saveRecord(state.user.uid, kind, { ...v, ...calc }, record);
      if (!calc.counted && calc.status === "Incomplete") {
        toast("Saved as Incomplete. It will be counted once both Time In and Time Out are valid.", "info");
      } else {
        toast(record ? "Record updated." : "Record saved. Totals updated.", "success");
      }
      if (onSaved) onSaved({ ...v, calc });
    } catch (err) {
      showError(friendlyError(err));
    } finally {
      saving = false;
      submitBtn.classList.remove("loading");
      refresh();
    }
  });

  refresh();
  return {
    refresh,
    setDate(date) {
      form.date.value = date;
      refresh();
    },
    focusFirst() {
      (form.date.value ? form.timeIn : form.date).focus();
    },
  };
}

/** Next calendar day that is a regular working day (used by "save & next day"). */
export function nextWorkingDate(dateStr) {
  let d = addDays(parseYMD(dateStr), 1);
  for (let i = 0; i < 14; i++) {
    const s = ymd(d);
    if (isWorkingDay(s, state.settings)) return s > todayStr() ? todayStr() : s;
    d = addDays(d, 1);
  }
  return todayStr();
}

/** Opens the edit pop-up for an existing record. */
export function openRecordModal(record) {
  const m = openModal({
    title: `Edit ${record.source === "previous" ? "previous OJT record" : "attendance"} · ${fmtDate(record.date)}`,
    size: "md",
    body: "<div data-host></div>",
  });
  mountRecordForm(m.body.querySelector("[data-host]"), {
    kind: record.source,
    record,
    submitLabel: "Save changes",
    onSaved: () => m.close(),
    onCancel: () => m.close(),
  });
  return m;
}
