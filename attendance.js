/* =====================================================================
   js/pages/attendance.js  —  My Attendance
   Today's clock-in / clock-out, this week at a glance, latest records.
   ===================================================================== */
import { state } from "../store.js";
import {
  computeRecord,
  fmtDuration,
  isHoliday,
  isWorkingDay,
  parseYMD,
  addDays,
  ymd,
  weekStart,
} from "../calc.js";
import { esc, fmt12, fmtDate, fmtDateLong, fmtHrs, fmtWeekday, nowHHMM, todayStr, friendlyError, delegate } from "../utils.js";
import { icon } from "../icons.js";
import { statusBadge, toast, confirmDialog, emptyState } from "../ui.js";
import { recordCard, bindRecordActions } from "../recordViews.js";
import * as dbApi from "../db.js";

function todayCard() {
  const today = todayStr();
  const rec = state.records.find((r) => r.date === today);
  const holiday = isHoliday(today, state.settings);
  const offDay = !isWorkingDay(today, state.settings);

  let notice = "";
  if (holiday) notice = `<div class="note note-warn">${icon("flag", 18)}<span>Today is a holiday${holiday.name ? ` (${esc(holiday.name)})` : ""}.</span></div>`;
  else if (offDay) notice = `<div class="note note-warn">${icon("info", 18)}<span>Today is not one of your regular working days.</span></div>`;

  let body;
  if (!rec) {
    body = `
      <p class="today-state">You have not clocked in today.</p>
      <button type="button" class="btn btn-primary btn-xl" data-clock="in">${icon("clock", 22)} Time In now</button>
      <p class="muted small">Uses your phone's current time (${esc(fmt12(nowHHMM()))}). Need a different time? <a href="#/add">Add it manually</a>.</p>`;
  } else if (rec.source === "previous") {
    body = `<p class="today-state">Today is already recorded as a previous OJT record. Edit it from <a href="#/history">Attendance History</a>.</p>`;
  } else if (rec.calc.status === "Absent") {
    body = `<p class="today-state">Today is marked <strong>Absent</strong>. Edit it from <a href="#/history">Attendance History</a> if that is wrong.</p>`;
  } else if (rec.timeIn && !rec.timeOut) {
    body = `
      <p class="today-state">Clocked in at <strong>${esc(fmt12(rec.timeIn))}</strong>${
        rec.calc.lateMinutes > 0 ? ` · <span class="text-red">late ${fmtDuration(rec.calc.lateMinutes)}</span>` : " · on time"
      }</p>
      <button type="button" class="btn btn-primary btn-xl" data-clock="out">${icon("logout", 22)} Time Out now</button>
      <p class="muted small">Until you time out, this day is Incomplete and is not counted.</p>`;
  } else {
    body = `
      <p class="today-state">${statusBadge(rec.calc.status)} ${esc(fmt12(rec.timeIn))} – ${esc(fmt12(rec.timeOut))}</p>
      <div class="preview-grid">
        <div><span>Rendered</span><strong>${rec.calc.counted ? fmtDuration(rec.calc.renderedMinutes) : "0 h"}</strong></div>
        <div><span>Late</span><strong>${rec.calc.lateMinutes ? fmtDuration(rec.calc.lateMinutes) : "None"}</strong></div>
      </div>`;
  }

  return `
    <section class="card today-card">
      <div class="card-head"><h3>Today</h3><span class="muted">${esc(fmtDateLong(today))}</span></div>
      ${notice}${body}
    </section>`;
}

function weekStrip() {
  const start = parseYMD(weekStart(todayStr()));
  const cells = [];
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const d = ymd(addDays(start, i));
    const rec = state.records.find((r) => r.date === d);
    const mins = rec && rec.calc.counted ? rec.calc.renderedMinutes : 0;
    total += mins;
    const cls = d === todayStr() ? "today" : "";
    const off = !isWorkingDay(d, state.settings) ? "off" : "";
    cells.push(`
      <div class="day ${cls} ${off}">
        <span>${esc(fmtWeekday(d))}</span>
        <strong>${mins ? fmtHrs(mins) : rec && rec.calc.status === "Absent" ? "A" : "–"}</strong>
        <em>${parseYMD(d).getDate()}</em>
      </div>`);
  }
  return `
    <section class="card">
      <div class="card-head"><h3>This week</h3><span class="muted">${fmtHrs(total)} h rendered</span></div>
      <div class="week-strip">${cells.join("")}</div>
    </section>`;
}

function recentList() {
  const list = state.records.slice(0, 7);
  if (!list.length) {
    return emptyState("calendar", "No attendance yet", "Tap “Time In now” above or add a record manually.");
  }
  return `<div class="cards">${list.map(recordCard).join("")}</div>`;
}

function render() {
  return `
    <section class="page-head">
      <div><h2>My Attendance</h2><p class="muted">Clock in and out, and review your latest days.</p></div>
      <a class="btn btn-ghost" href="#/add">${icon("plus", 18)} Add manually</a>
    </section>
    <div data-today>${todayCard()}</div>
    <div data-week>${weekStrip()}</div>
    <section>
      <div class="section-head"><h3>Latest records</h3><a href="#/history" class="link">View all history</a></div>
      <div data-recent>${recentList()}</div>
    </section>`;
}

async function clock(kind) {
  const today = todayStr();
  const s = state.settings;
  try {
    if (kind === "in") {
      if (isHoliday(today, s) || !isWorkingDay(today, s)) {
        const ok = await confirmDialog({
          title: "Not a regular duty day",
          message: "Today is a holiday or not one of your working days. Record your time in anyway?",
          confirmText: "Yes, time in",
        });
        if (!ok) return;
      }
      const v = { date: today, timeIn: nowHHMM(), timeOut: "", statusMode: "auto", remarks: "" };
      await dbApi.saveRecord(state.user.uid, "daily", { ...v, ...computeRecord(v, s) }, null);
      toast(`Timed in at ${fmt12(v.timeIn)}.`, "success");
    } else {
      const rec = state.records.find((r) => r.date === today && r.source === "daily");
      if (!rec) return;
      const v = { ...rec, timeOut: nowHHMM() };
      if (v.timeOut <= v.timeIn) {
        toast("Your time out must be later than your time in. Try again in a minute.", "error");
        return;
      }
      await dbApi.saveRecord(state.user.uid, "daily", { ...v, ...computeRecord(v, s) }, rec);
      toast(`Timed out at ${fmt12(v.timeOut)}. Hours added.`, "success");
    }
  } catch (err) {
    toast(friendlyError(err), "error");
  }
}

function refresh(root) {
  root.querySelector("[data-today]").innerHTML = todayCard();
  root.querySelector("[data-week]").innerHTML = weekStrip();
  root.querySelector("[data-recent]").innerHTML = recentList();
}

export default {
  title: "My Attendance",
  render,
  refresh,
  mount(root) {
    bindRecordActions(root);
    delegate(root, "click", "[data-clock]", async (e, btn) => {
      btn.disabled = true;
      await clock(btn.dataset.clock);
      btn.disabled = false;
    });
  },
};
