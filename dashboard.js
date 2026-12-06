/* =====================================================================
   js/pages/dashboard.js  —  Dashboard
   Everything here reads state.summary, which the calculation engine
   recomputes whenever any record or setting changes.
   ===================================================================== */
import { state, displayName } from "../store.js";
import { aggregate, fmtDuration } from "../calc.js";
import { esc, fmtDate, fmtDateLong, fmtHrs, fmtShort, todayStr } from "../utils.js";
import { icon } from "../icons.js";
import { barChart, statusBadge } from "../ui.js";

function stat(iconName, label, value, sub = "", tone = "") {
  return `
    <div class="stat ${tone}">
      <div class="stat-icon">${icon(iconName, 20)}</div>
      <div class="stat-body">
        <span class="stat-label">${esc(label)}</span>
        <strong class="stat-value">${value}</strong>
        ${sub ? `<span class="stat-sub">${sub}</span>` : ""}
      </div>
    </div>`;
}

function render() {
  const sm = state.summary;
  const est = sm.estimate;
  const first = displayName().split(" ")[0];
  const hasRecords = state.records.length > 0;

  let remainingSub = "";
  if (est.remainingDays > 0 && est.dailyMinutes > 0) {
    remainingSub = `${est.fullDays} full day${est.fullDays === 1 ? "" : "s"}${
      est.extraMinutes ? ` + ${fmtDuration(est.extraMinutes)}` : ""
    }`;
  }

  let heroNote;
  if (sm.completed) {
    heroNote = `<p class="hero-note success">${icon("check", 18)} Congratulations! You have completed your required OJT hours.</p>`;
  } else if (!hasRecords) {
    heroNote = `<p class="hero-note">${icon("info", 18)} No attendance yet. Start with <a href="#/attendance">My Attendance</a>, or encode what you already rendered in <a href="#/previous">Previous OJT Records</a>.</p>`;
  } else {
    heroNote = `<p class="hero-note">${icon("trend", 18)} You need <strong>${fmtHrs(sm.remainingMinutes)} more hours</strong> — about <strong>${est.remainingDays} duty day${
      est.remainingDays === 1 ? "" : "s"
    }</strong>${est.completionDate ? ` (target finish: <strong>${esc(fmtDate(est.completionDate))}</strong>)` : ""}.</p>`;
  }

  const warnIncomplete =
    sm.incomplete > 0
      ? `<div class="note note-warn">${icon("alert", 18)}<span>${sm.incomplete} incomplete record${
          sm.incomplete === 1 ? " is" : "s are"
        } not counted yet. Open <a href="#/history">Attendance History</a> and add the missing time.</span></div>`
      : "";

  // last 8 weeks (weeks with hours, newest 8)
  const weeks = aggregate(state.records, "week").slice(-8);
  const chart = barChart(
    weeks.map((w) => ({ label: fmtShort(w.key), value: w.minutes, title: `Week of ${fmtDate(w.key)}: ${fmtDuration(w.minutes)}` }))
  );

  const recent = state.records.slice(0, 5);
  const recentHtml = recent.length
    ? recent
        .map(
          (r) => `
        <li>
          <div><strong>${esc(fmtDate(r.date))}</strong>
            <span class="muted small">${r.calc.counted ? fmtDuration(r.calc.renderedMinutes) : "not counted"}${
              r.calc.lateMinutes > 0 ? ` · late ${fmtDuration(r.calc.lateMinutes)}` : ""
            }</span></div>
          ${statusBadge(r.calc.status)}
        </li>`
        )
        .join("")
    : `<li class="muted">Nothing recorded yet.</li>`;

  return `
    <section class="page-head">
      <div>
        <h2>Hello, ${esc(first)} 👋</h2>
        <p class="muted">${esc(fmtDateLong(todayStr()))}</p>
      </div>
      <a class="btn btn-primary" href="#/add">${icon("plus", 18)} Add attendance</a>
    </section>

    <section class="card hero">
      <div class="hero-top">
        <div>
          <span class="eyebrow">OJT completion</span>
          <div class="hero-percent">${sm.percent.toFixed(2)}<small>%</small></div>
        </div>
        <div class="hero-figures">
          <div><span>Required</span><strong>${fmtHrs(sm.requiredMinutes)} h</strong></div>
          <div><span>Rendered</span><strong>${fmtHrs(sm.renderedMinutes)} h</strong></div>
          <div><span>Remaining</span><strong>${fmtHrs(sm.remainingMinutes)} h</strong></div>
        </div>
      </div>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${sm.percent.toFixed(
        2
      )}" aria-label="OJT completion">
        <div class="progress-fill" style="width:${sm.percent.toFixed(2)}%"></div>
      </div>
      ${heroNote}
    </section>

    ${warnIncomplete}

    <section class="stats">
      ${stat("flag", "Total required hours", `${fmtHrs(sm.requiredMinutes)} h`)}
      ${stat("clock", "Total rendered hours", `${fmtHrs(sm.renderedMinutes)} h`, "", "tone-green")}
      ${stat("trend", "Remaining OJT hours", `${fmtHrs(sm.remainingMinutes)} h`, "", "tone-amber")}
      ${stat("check", "Completed duty days", String(sm.countedDays), sm.halfDays ? `${sm.halfDays} half day${sm.halfDays === 1 ? "" : "s"}` : "")}
      ${stat("alert", "Total late hours", `${fmtHrs(sm.lateMinutes)} h`, `${sm.lateDays} late day${sm.lateDays === 1 ? "" : "s"} · ${fmtDuration(sm.lateMinutes)}`, "tone-red")}
      ${stat(
        "calendar",
        "Est. remaining duty days",
        est.remainingDays ? String(est.remainingDays) : sm.completed ? "0" : "—",
        remainingSub || (est.dailyMinutes ? "" : "Check your schedule")
      )}
      ${stat(
        "flag",
        "Est. completion date",
        est.completionDate ? esc(fmtDate(est.completionDate)) : sm.completed ? "Done" : "—",
        est.completionDate ? "skips weekends &amp; holidays" : "",
        "tone-green"
      )}
      ${stat("user", "Absences", String(sm.absences), sm.incomplete ? `${sm.incomplete} incomplete` : "")}
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="card-head"><h3>Hours per week</h3><a href="#/reports" class="link">Full report</a></div>
        ${chart}
      </div>
      <div class="card">
        <div class="card-head"><h3>Recent records</h3><a href="#/history" class="link">View all</a></div>
        <ul class="plain-list">${recentHtml}</ul>
      </div>
    </section>`;
}

export default {
  title: "Dashboard",
  render,
  mount() {},
};
