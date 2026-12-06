/* =====================================================================
   js/pages/addAttendance.js  —  Add Attendance (manual entry)
   ===================================================================== */
import { state } from "../store.js";
import { todayStr } from "../utils.js";
import { icon } from "../icons.js";
import { mountRecordForm } from "../recordForm.js";
import { recordCard, bindRecordActions } from "../recordViews.js";
import { emptyState } from "../ui.js";

let form = null;

function recentHtml() {
  const list = state.records.filter((r) => r.source === "daily").slice(0, 3);
  if (!list.length) return emptyState("calendar", "Nothing here yet", "Records you add will appear here.");
  return `<div class="cards">${list.map(recordCard).join("")}</div>`;
}

function render() {
  return `
    <section class="page-head">
      <div><h2>Add Attendance</h2><p class="muted">Record a day of duty. Late time and credited hours are calculated for you.</p></div>
    </section>
    <section class="card form-card"><div data-form></div></section>
    <section>
      <div class="section-head"><h3>Latest daily records</h3><a href="#/history" class="link">View all</a></div>
      <div data-recent>${recentHtml()}</div>
    </section>
    <p class="muted small">${icon("info", 14)} Adding days you worked <em>before</em> using this app? Use
      <a href="#/previous">Previous OJT Records</a> so they are kept separate from your daily log.</p>`;
}

function mountForm(root) {
  form = mountRecordForm(root.querySelector("[data-form]"), {
    kind: "daily",
    defaultDate: todayStr(),
    onSaved: () => mountForm(root), // start a fresh form
  });
}

export default {
  title: "Add Attendance",
  render,
  refresh(root) {
    root.querySelector("[data-recent]").innerHTML = recentHtml();
    if (form) form.refresh();
  },
  mount(root) {
    bindRecordActions(root);
    mountForm(root);
  },
};
