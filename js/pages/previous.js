/* =====================================================================
   js/pages/previous.js  —  Previous OJT Records
   For days the student worked BEFORE using the app. The student reads
   the physical logbook (or the uploaded picture) and encodes each day.
   These records count toward the overall rendered hours.
   ===================================================================== */
import { state } from "../store.js";
import { fmtDuration } from "../calc.js";
import { esc, todayStr, fmtHrs, pluralize } from "../utils.js";
import { icon } from "../icons.js";
import { mountRecordForm, nextWorkingDate } from "../recordForm.js";
import { recordRow, recordCard, bindRecordActions } from "../recordViews.js";
import { emptyState } from "../ui.js";

let form = null;

function previousRecords() {
  return state.records.filter((r) => r.source === "previous");
}

function listHtml() {
  const list = previousRecords();
  if (!list.length) {
    return emptyState("book", "No previous records yet", "Encode the days from your logbook using the form above.");
  }
  const counted = list.filter((r) => r.calc.counted);
  const total = counted.reduce((sum, r) => sum + r.calc.renderedMinutes, 0);
  return `
    <p class="muted">${pluralize(list.length, "record", "records")} · <strong>${fmtHrs(total)} h</strong> counted
      (${fmtDuration(total)}) toward your total.</p>
    <div class="table-wrap only-desktop">
      <table class="table">
        <thead><tr><th>Date</th><th>Time In</th><th>Time Out</th><th>Late</th><th>Credited</th><th>Status</th><th>Remarks</th><th>Evidence</th><th></th></tr></thead>
        <tbody>${list.map(recordRow).join("")}</tbody>
      </table>
    </div>
    <div class="cards only-mobile">${list.map(recordCard).join("")}</div>`;
}

/** Suggest a sensible first date for the next record. */
function suggestedDate(params) {
  const fromLink = params.get("date");
  if (fromLink && /^\d{4}-\d{2}-\d{2}$/.test(fromLink) && fromLink <= todayStr()) return fromLink;
  const list = previousRecords();
  if (list.length) return nextWorkingDate(list[0].date);
  return state.settings.startDate && state.settings.startDate <= todayStr() ? state.settings.startDate : "";
}

function render() {
  return `
    <section class="page-head">
      <div><h2>Previous OJT Records</h2><p class="muted">Encode the days you rendered before using this app.</p></div>
      <a class="btn btn-ghost" href="#/uploads">${icon("image", 18)} Logbook pictures</a>
    </section>

    <section class="card steps-card">
      <ol class="steps">
        <li><span>1</span><div><strong>Upload</strong><p>Take or choose photos of your logbook / DTR pages in <a href="#/uploads">Logbook / DTR Uploads</a>.</p></div></li>
        <li><span>2</span><div><strong>Encode</strong><p>Type the date, time in and time out for each day below. Pictures only serve as proof.</p></div></li>
        <li><span>3</span><div><strong>Verify</strong><p>Check the live calculation. Hours are credited only after you press Save.</p></div></li>
      </ol>
    </section>

    <section class="card form-card"><div data-form></div></section>

    <section>
      <div class="section-head"><h3>Encoded previous records</h3></div>
      <div data-list>${listHtml()}</div>
    </section>`;
}

function mountForm(root, date) {
  form = mountRecordForm(root.querySelector("[data-form]"), {
    kind: "previous",
    defaultDate: date,
    submitLabel: "Save & enter next day",
    onSaved: (saved) => {
      mountForm(root, nextWorkingDate(saved.date));
      root.querySelector("[data-form]").scrollIntoView({ behavior: "smooth", block: "start" });
    },
  });
}

export default {
  title: "Previous OJT Records",
  render,
  refresh(root) {
    root.querySelector("[data-list]").innerHTML = listHtml();
    if (form) form.refresh();
  },
  mount(root, ctx) {
    bindRecordActions(root);
    mountForm(root, suggestedDate(ctx.params));
  },
};
