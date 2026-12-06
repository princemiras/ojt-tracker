// Run with:  node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  computeRecord,
  withCalc,
  summarize,
  aggregate,
  expectedDailyMinutes,
  fmtDuration,
  weekStart,
  isWorkingDay,
} from "../js/calc.js";

const S = normalizeSettings({});
const rec = (timeIn, timeOut, extra = {}) => ({ date: "2026-12-01", timeIn, timeOut, ...extra });

test("default schedule: 7:00-17:00 = 9 h rendered, not late", () => {
  const c = computeRecord(rec("07:00", "17:00"), S);
  assert.equal(c.renderedMinutes, 540);
  assert.equal(c.lateMinutes, 0);
  assert.equal(c.status, "Present");
  assert.equal(c.counted, true);
});

test("expected daily minutes = 540", () => assert.equal(expectedDailyMinutes(S), 540));

test("8:05 AM = 65 minutes late, rendered 7 h 55 m (no double deduction)", () => {
  const c = computeRecord(rec("08:05", "17:00"), S);
  assert.equal(c.lateMinutes, 65);
  assert.equal(c.renderedMinutes, 475);
  assert.equal(fmtDuration(c.renderedMinutes), "7 h 55 m");
  assert.equal(c.status, "Late");
});

test("8:04 AM is inside the grace period: not late, rendered from actual time-in", () => {
  const c = computeRecord(rec("08:04", "17:00"), S);
  assert.equal(c.lateMinutes, 0);
  assert.equal(c.renderedMinutes, 476);
  assert.equal(c.status, "Present");
});

test("7:30 AM arrival is not late", () => {
  const c = computeRecord(rec("07:30", "17:00"), S);
  assert.equal(c.lateMinutes, 0);
  assert.equal(c.renderedMinutes, 510);
});

test("early arrival / overtime are capped by default, counted when enabled", () => {
  assert.equal(computeRecord(rec("06:30", "17:30"), S).renderedMinutes, 540);
  const s2 = normalizeSettings({ countEarlyArrival: true, countOvertime: true });
  assert.equal(computeRecord(rec("06:30", "17:30"), s2).renderedMinutes, 600);
});

test("lunch overlap: morning only (7-12) = 5 h => Half Day", () => {
  const c = computeRecord(rec("07:00", "12:00"), S);
  assert.equal(c.renderedMinutes, 300);
  assert.equal(c.status, "Half Day");
});

test("afternoon only (13-17) = 4 h, Half Day, late minutes still computed", () => {
  const c = computeRecord(rec("13:00", "17:00"), S);
  assert.equal(c.renderedMinutes, 240);
  assert.equal(c.lateMinutes, 360);
  assert.equal(c.status, "Half Day");
});

test("partial lunch overlap (11:00-12:30 loses only 30 min)", () => {
  const c = computeRecord(rec("11:00", "12:30"), S);
  assert.equal(c.renderedMinutes, 60 + 0); // 11:00-12:00 only
});

test("missing time out => Incomplete and NOT counted", () => {
  const c = computeRecord(rec("07:00", ""), S);
  assert.equal(c.status, "Incomplete");
  assert.equal(c.counted, false);
  assert.equal(c.renderedMinutes, 0);
});

test("time out before time in => Incomplete with an issue", () => {
  const c = computeRecord(rec("10:00", "09:00"), S);
  assert.equal(c.counted, false);
  assert.ok(c.issues.length > 0);
});

test("Absent never counts, even if times exist", () => {
  const c = computeRecord(rec("07:00", "17:00", { statusMode: "Absent" }), S);
  assert.equal(c.status, "Absent");
  assert.equal(c.renderedMinutes, 0);
  assert.equal(c.counted, false);
});

test("outside duty window (18:00-19:00) yields no creditable time", () => {
  const c = computeRecord(rec("18:00", "19:00"), S);
  assert.equal(c.counted, false);
});

test("PROJECT EXAMPLE: 486 required, 210 rendered => 276 remaining => 31 days", () => {
  const items = [{ date: "2026-12-01", calc: { counted: true, renderedMinutes: 210 * 60, lateMinutes: 0, status: "Present" } }];
  const sum = summarize(items, S, new Date(2026, 11, 7, 8, 0));
  assert.equal(sum.remainingMinutes, 276 * 60);
  assert.equal(sum.estimate.remainingDays, 31);
  assert.equal(sum.estimate.fullDays, 30);
  assert.equal(sum.estimate.extraMinutes, 360); // 30 full days + 6 h
});

test("percentage: 156 of 486 hours = 32.10 %", () => {
  const items = [{ date: "2026-12-01", calc: { counted: true, renderedMinutes: 156 * 60, lateMinutes: 0, status: "Present" } }];
  const sum = summarize(items, S);
  assert.equal(sum.percent.toFixed(2), "32.10");
});

test("remaining hours never negative, percent capped at 100", () => {
  const items = [{ date: "2026-12-01", calc: { counted: true, renderedMinutes: 500 * 60, lateMinutes: 0, status: "Present" } }];
  const sum = summarize(items, S);
  assert.equal(sum.remainingMinutes, 0);
  assert.equal(sum.percent, 100);
  assert.equal(sum.completed, true);
  assert.equal(sum.estimate.completionDate, null);
});

test("completion date skips weekends and holidays", () => {
  // 2026-12-07 is a Monday. Need 18 h = 2 full days.
  const s = normalizeSettings({ requiredHours: 18 });
  const mon = new Date(2026, 11, 7, 8, 0);
  assert.equal(summarize([], s, mon).estimate.completionDate, "2026-12-08"); // Mon + Tue
  const withHoliday = normalizeSettings({ requiredHours: 18, holidays: [{ date: "2026-12-08", name: "Test" }] });
  assert.equal(summarize([], withHoliday, mon).estimate.completionDate, "2026-12-09");
  // Friday evening -> next duty days are Mon + Tue
  const friEvening = new Date(2026, 11, 4, 18, 0);
  assert.equal(summarize([], s, friEvening).estimate.completionDate, "2026-12-08");
});

test("today already counted => estimate starts tomorrow", () => {
  const s = normalizeSettings({ requiredHours: 27 }); // 3 days
  const items = withCalc([{ date: "2026-12-07", timeIn: "07:00", timeOut: "17:00" }], s);
  const sum = summarize(items, s, new Date(2026, 11, 7, 9, 0));
  assert.equal(sum.renderedMinutes, 540);
  assert.equal(sum.estimate.remainingDays, 2);
  assert.equal(sum.estimate.completionDate, "2026-12-09");
});

test("totals only include counted records; late hours summed", () => {
  const s = S;
  const items = withCalc(
    [
      { date: "2026-12-01", timeIn: "07:00", timeOut: "17:00" }, // 540
      { date: "2026-12-02", timeIn: "08:05", timeOut: "17:00" }, // 475, late 65
      { date: "2026-12-03", timeIn: "07:00", timeOut: "" }, // incomplete
      { date: "2026-12-04", statusMode: "Absent" },
    ],
    s
  );
  const sum = summarize(items, s, new Date(2026, 11, 7, 8, 0));
  assert.equal(sum.renderedMinutes, 1015);
  assert.equal(sum.lateMinutes, 65);
  assert.equal(sum.countedDays, 2);
  assert.equal(sum.absences, 1);
  assert.equal(sum.incomplete, 1);
});

test("aggregate by week and month", () => {
  const items = withCalc(
    [
      { date: "2026-11-30", timeIn: "07:00", timeOut: "17:00" }, // Mon (week of 11-30)
      { date: "2026-12-01", timeIn: "07:00", timeOut: "17:00" },
      { date: "2026-12-07", timeIn: "07:00", timeOut: "17:00" },
    ],
    S
  );
  const weeks = aggregate(items, "week");
  assert.deepEqual(weeks.map((w) => [w.key, w.minutes]), [["2026-11-30", 1080], ["2026-12-07", 540]]);
  const months = aggregate(items, "month");
  assert.deepEqual(months.map((m) => [m.key, m.minutes]), [["2026-11", 540], ["2026-12", 1080]]);
});

test("helpers", () => {
  assert.equal(weekStart("2026-12-06"), "2026-11-30"); // Sunday belongs to the Monday before
  assert.equal(isWorkingDay("2026-12-06", S), false);
  assert.equal(isWorkingDay("2026-12-07", S), true);
  assert.equal(DEFAULT_SETTINGS.requiredHours, 486);
});
