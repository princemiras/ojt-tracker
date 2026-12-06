/* =====================================================================
   js/pages/history.js  —  Attendance History
   Search, filter by date / month / year / status, view, edit, delete.
   Table on desktop, cards on phones.
   ===================================================================== */
import { state } from "../store.js";
import { STATUSES, fmtDuration } from "../calc.js";
import { esc, fmtDate, fmtDateLong, fmtHrs, debounce, pluralize, todayStr } from "../utils.js";
import { icon } from "../icons.js";
import { emptyState } from "../ui.js";
import { recordRow, recordCard, bindRecordActions } from "../recordViews.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Filters survive while you move between pages.
const filters = { q: "", date: "", month: "", year: "", status: "", source: "" };

function years() {
  const set = new Set(state.records.map((r) => r.date.slice(0, 4)));
  set.add(todayStr().slice(0, 4));
  return [...set].sort().reverse();
}

function matches(r) {
  const f = filters;
  if (f.date && r.date !== f.date) return false;
  if (f.month && r.date.slice(5, 7) !== f.month) return false;
  if (f.year && r.date.slice(0, 4) !== f.year) return false;
  if (f.status && r.calc.status !== f.status) return false;
  if (f.source && r.source !== f.source) return false;
  if (f.q) {
    const hay = [r.date, fmtDate(r.date), fmtDateLong(r.date), r.remarks, r.calc.status, r.timeIn, r.timeOut]
      .join(" ")
      .toLowerCase();
    if (!hay.includes(f.q.toLowerCase())) return false;
  }
  return true;
}

function filterBar() {
  const opt = (value, label, current) => `<option value="${esc(value)}" ${value === current ? "selected" : ""}>${esc(label)}</option>`;
  return `
    <section class="card filters">
      <div class="field grow">
        <label for="f-q">Search</label>
        <div class="input-icon">${icon("search", 18)}<input type="search" id="f-q" data-filter="q" placeholder="Date, status or remarks" value="${esc(filters.q)}" /></div>
      </div>
      <div class="field"><label for="f-date">Date</label><input type="date" id="f-date" data-filter="date" value="${esc(filters.date)}" /></div>
      <div class="field"><label for="f-month">Month</label>
        <select id="f-month" data-filter="month">${opt("", "All months", filters.month)}${MONTHS.map((m, i) => opt(String(i + 1).padStart(2, "0"), m, filters.month)).join("")}</select></div>
      <div class="field"><label for="f-year">Year</label>
        <select id="f-year" data-filter="year">${opt("", "All years", filters.year)}${years().map((y) => opt(y, y, filters.year)).join("")}</select></div>
      <div class="field"><label for="f-status">Status</label>
        <select id="f-status" data-filter="status">${opt("", "All statuses", filters.status)}${STATUSES.map((s) => opt(s, s, filters.status)).join("")}</select></div>
      <div class="field"><label for="f-source">Type</label>
        <select id="f-source" data-filter="source">${opt("", "All records", filters.source)}${opt("daily", "Daily attendance", filters.source)}${opt("previous", "Previous OJT", filters.source)}</select></div>
      <button type="button" class="btn btn-ghost" data-clear>Clear</button>
    </section>`;
}

function listHtml() {
  const all = state.records;
  const list = all.filter(matches);
  if (!all.length) {
    return emptyState("list", "No records yet", "Your attendance history will appear here.", `<a class="btn btn-primary" href="#/add">${icon("plus", 18)} Add attendance</a>`);
  }
  if (!list.length) {
    return emptyState("search", "No matching records", "Try changing or clearing the filters.");
  }
  const minutes = list.filter((r) => r.calc.counted).reduce((a, r) => a + r.calc.renderedMinutes, 0);
  const late = list.filter((r) => r.calc.counted).reduce((a, r) => a + r.calc.lateMinutes, 0);
  return `
    <p class="muted result-count">${pluralize(list.length, "record", "records")} · <strong>${fmtHrs(minutes)} h</strong> credited${
      late ? ` · ${fmtDuration(late)} late` : ""
    }</p>
    <div class="table-wrap only-desktop">
      <table class="table">
        <thead><tr><th>Date</th><th>Time In</th><th>Time Out</th><th>Late</th><th>Rendered</th><th>Status</th><th>Remarks</th><th>Evidence</th><th>Actions</th></tr></thead>
        <tbody>${list.map(recordRow).join("")}</tbody>
      </table>
    </div>
    <div class="cards only-mobile">${list.map(recordCard).join("")}</div>`;
}

function render() {
  return `
    <section class="page-head">
      <div><h2>Attendance History</h2><p class="muted">Every day you have recorded, both daily and previous.</p></div>
      <a class="btn btn-primary" href="#/add">${icon("plus", 18)} Add attendance</a>
    </section>
    ${filterBar()}
    <div data-list>${listHtml()}</div>`;
}

export default {
  title: "Attendance History",
  render,
  refresh(root) {
    // only the list is redrawn, so a filter you are typing in keeps focus
    root.querySelector("[data-list]").innerHTML = listHtml();
  },
  mount(root) {
    bindRecordActions(root);
    const redraw = () => (root.querySelector("[data-list]").innerHTML = listHtml());
    const debouncedRedraw = debounce(redraw, 150);

    // one listener for every filter control
    const onFilter = (e) => {
      const el = e.target.closest("[data-filter]");
      if (!el) return;
      filters[el.dataset.filter] = el.value.trim();
      if (el.type === "search") debouncedRedraw();
      else redraw();
    };
    root.addEventListener("input", onFilter);
    root.addEventListener("change", onFilter);

    root.querySelector("[data-clear]").addEventListener("click", () => {
      Object.keys(filters).forEach((k) => (filters[k] = ""));
      root.querySelectorAll("[data-filter]").forEach((el) => (el.value = ""));
      redraw();
    });
  },
};
