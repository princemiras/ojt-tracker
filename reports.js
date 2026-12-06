/* =====================================================================
   js/pages/reports.js  —  Reports & Summary
   Daily / weekly / monthly rendered hours, late hours, attendance summary
   and completion progress. "Print / Save as PDF" uses the browser's print
   dialog (choose "Save as PDF" as the destination). CSV opens in Excel.
   ===================================================================== */
import { state, displayName } from "../store.js";
import { aggregate, fmtDuration, STATUSES } from "../calc.js";
import {
  esc,
  fmtDate,
  fmtDateLong,
  fmtHrs,
  fmtMonth,
  fmtShort,
  fmtWeekday,
  fmt12,
  todayStr,
  downloadText,
  csvCell,
  delegate,
} from "../utils.js";
import { icon } from "../icons.js";
import { barChart, emptyState } from "../ui.js";
import { hoursDecimal } from "../calc.js";

let monthFilter = ""; // "" = all time, otherwise "YYYY-MM"

function monthOptions() {
  const set = new Set(state.records.map((r) => r.date.slice(0, 7)));
  set.add(todayStr().slice(0, 7));
  return [...set].sort().reverse();
}

function scopedRecords() {
  const list = monthFilter ? state.records.filter((r) => r.date.startsWith(monthFilter)) : state.records;
  return [...list].sort((a, b) => a.date.localeCompare(b.date));
}

function dailyTable() {
  const list = scopedRecords();
  if (!list.length) return emptyState("calendar", "No records in this period", "Choose another month or add attendance.");
  const counted = list.filter((r) => r.calc.counted);
  const totalMin = counted.reduce((a, r) => a + r.calc.renderedMinutes, 0);
  const totalLate = counted.reduce((a, r) => a + r.calc.lateMinutes, 0);
  const rows = list
    .map(
      (r) => `
      <tr>
        <td>${esc(fmtDate(r.date))} <span class="muted small">${esc(fmtWeekday(r.date))}</span></td>
        <td>${esc(fmt12(r.timeIn))}</td>
        <td>${esc(fmt12(r.timeOut))}</td>
        <td>${r.calc.lateMinutes ? fmtDuration(r.calc.lateMinutes) : "—"}</td>
        <td>${r.calc.counted ? fmtDuration(r.calc.renderedMinutes) : "—"}</td>
        <td>${esc(r.calc.status)}${r.source === "previous" ? ' <span class="muted small">(previous)</span>' : ""}</td>
      </tr>`
    )
    .join("");
  return `
    <div class="table-wrap">
      <table class="table compact">
        <thead><tr><th>Date</th><th>Time In</th><th>Time Out</th><th>Late</th><th>Rendered</th><th>Status</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><td colspan="3">Total (${counted.length} counted day${counted.length === 1 ? "" : "s"})</td>
          <td>${fmtDuration(totalLate)}</td><td>${fmtDuration(totalMin)} (${fmtHrs(totalMin)} h)</td><td></td></tr></tfoot>
      </table>
    </div>`;
}

function periodTable(rows, labelFn) {
  if (!rows.length) return `<p class="muted">No hours recorded yet.</p>`;
  return `
    <div class="table-wrap">
      <table class="table compact">
        <thead><tr><th>Period</th><th>Days</th><th>Late</th><th>Rendered</th></tr></thead>
        <tbody>${rows
          .slice()
          .reverse()
          .map(
            (r) => `<tr><td>${esc(labelFn(r.key))}</td><td>${r.days}</td><td>${r.lateMinutes ? fmtDuration(r.lateMinutes) : "—"}</td>
              <td>${fmtDuration(r.minutes)} <span class="muted small">(${fmtHrs(r.minutes)} h)</span></td></tr>`
          )
          .join("")}</tbody>
      </table>
    </div>`;
}

function render() {
  const sm = state.summary;
  const est = sm.estimate;
  const p = state.profile || {};
  const weeks = aggregate(state.records, "week");
  const months = aggregate(state.records, "month");

  const statusCounts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  state.records.forEach((r) => (statusCounts[r.calc.status] = (statusCounts[r.calc.status] || 0) + 1));

  const monthSelect = `
    <select id="rep-month" aria-label="Month for the daily report">
      <option value="">All time</option>
      ${monthOptions()
        .map((m) => `<option value="${m}" ${m === monthFilter ? "selected" : ""}>${esc(fmtMonth(m))}</option>`)
        .join("")}
    </select>`;

  return `
    <section class="page-head no-print">
      <div><h2>Reports</h2><p class="muted">Summaries of your rendered hours. Print or save them as PDF.</p></div>
      <div class="head-actions">
        <button type="button" class="btn btn-ghost" data-csv>${icon("download", 18)} CSV (Excel)</button>
        <button type="button" class="btn btn-primary" data-print>${icon("printer", 18)} Print / Save as PDF</button>
      </div>
    </section>

    <section class="print-only report-header">
      <h1>OJT Attendance Report</h1>
      <p><strong>${esc(displayName())}</strong>${p.studentId ? ` · ID ${esc(p.studentId)}` : ""}</p>
      <p>${esc([p.course, p.school].filter(Boolean).join(" · "))}</p>
      <p>${p.company ? "Company: " + esc(p.company) : ""}${state.settings.supervisorName ? " · Supervisor: " + esc(state.settings.supervisorName) : ""}</p>
      <p class="muted">Generated ${esc(fmtDateLong(todayStr()))}</p>
    </section>

    <section class="card">
      <div class="card-head"><h3>OJT completion summary</h3><strong>${sm.percent.toFixed(2)}%</strong></div>
      <div class="progress"><div class="progress-fill" style="width:${sm.percent.toFixed(2)}%"></div></div>
      <div class="summary-grid">
        <div><span>Required hours</span><strong>${fmtHrs(sm.requiredMinutes)} h</strong></div>
        <div><span>Total rendered</span><strong>${fmtHrs(sm.renderedMinutes)} h</strong></div>
        <div><span>Remaining</span><strong>${fmtHrs(sm.remainingMinutes)} h</strong></div>
        <div><span>Total late</span><strong>${fmtDuration(sm.lateMinutes)}</strong></div>
        <div><span>Duty days completed</span><strong>${sm.countedDays}</strong></div>
        <div><span>Est. remaining days</span><strong>${est.remainingDays}</strong></div>
        <div><span>Est. completion</span><strong>${est.completionDate ? esc(fmtDate(est.completionDate)) : sm.completed ? "Completed" : "—"}</strong></div>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h3>Attendance summary</h3></div>
      <div class="chips">${STATUSES.map(
        (s) => `<span class="chip"><strong>${statusCounts[s] || 0}</strong> ${esc(s)}</span>`
      ).join("")}</div>
    </section>

    <section class="card">
      <div class="card-head"><h3>Daily rendered hours</h3><span class="no-print">${monthSelect}</span></div>
      <div data-daily>${dailyTable()}</div>
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="card-head"><h3>Weekly rendered hours</h3></div>
        <div class="no-print">${barChart(weeks.slice(-8).map((w) => ({ label: fmtShort(w.key), value: w.minutes, title: `Week of ${fmtDate(w.key)}` })))}</div>
        ${periodTable(weeks, (k) => `Week of ${fmtDate(k)}`)}
      </div>
      <div class="card">
        <div class="card-head"><h3>Monthly rendered hours</h3></div>
        <div class="no-print">${barChart(months.slice(-8).map((m) => ({ label: fmtMonth(m.key).slice(0, 3), value: m.minutes, title: fmtMonth(m.key) })))}</div>
        ${periodTable(months, fmtMonth)}
      </div>
    </section>`;
}

function exportCsv() {
  const list = scopedRecords();
  const header = ["Date", "Type", "Time In", "Time Out", "Late (minutes)", "Rendered (minutes)", "Rendered (hours)", "Status", "Counted", "Remarks"];
  const lines = [header.map(csvCell).join(",")];
  for (const r of list) {
    lines.push(
      [
        r.date,
        r.source === "previous" ? "Previous OJT" : "Daily",
        r.timeIn,
        r.timeOut,
        r.calc.lateMinutes,
        r.calc.renderedMinutes,
        hoursDecimal(r.calc.renderedMinutes),
        r.calc.status,
        r.calc.counted ? "Yes" : "No",
        r.remarks,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  const name = `ojt-attendance-${monthFilter || "all"}.csv`;
  downloadText(name, lines.join("\r\n"));
}

export default {
  title: "Reports",
  render,
  mount(root) {
    root.querySelector("#rep-month").addEventListener("change", (e) => {
      monthFilter = e.target.value;
      root.querySelector("[data-daily]").innerHTML = dailyTable();
    });
    delegate(root, "click", "[data-print]", () => window.print());
    delegate(root, "click", "[data-csv]", exportCsv);
  },
};
