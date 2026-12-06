/* =====================================================================
   js/calc.js  —  THE CALCULATION ENGINE
   ---------------------------------------------------------------------
   Pure functions only: no DOM, no Firebase. Every number you see in the
   dashboard, history, and reports comes from here, so they always agree.

   KEY RULES (see README for the full explanation)
   1. Rendered time = actual time between Time In and Time Out, minus the
      part of that window that overlaps the unpaid lunch break.
   2. Late minutes = Time In - Official Time In, but ONLY when Time In is
      after the grace limit (default 08:04, so 08:05 is late).
   3. Late time is NOT subtracted a second time. It is already missing from
      rendered time because the student simply arrived later.
   4. Incomplete / Absent records are never counted.
   5. Remaining hours never go below zero.
   ===================================================================== */

export const STATUSES = ["Present", "Late", "Absent", "Half Day", "Incomplete"];

export const DEFAULT_SETTINGS = {
  requiredHours: 486,
  startDate: "",
  workingDays: [1, 2, 3, 4, 5], // 0 = Sunday ... 6 = Saturday
  officialTimeIn: "07:00",
  officialTimeOut: "17:00",
  graceUntil: "08:04", // last minute that is NOT late
  lunchStart: "12:00",
  lunchEnd: "13:00",
  halfDayMaxHours: 5, // rendered hours at or below this = Half Day
  countEarlyArrival: false, // false = credit starts at official time-in
  countOvertime: false, // false = credit stops at official time-out
  holidays: [], // [{ date: "YYYY-MM-DD", name: "..." }]
  supervisorName: "",
};

/* ------------------------------ date/time helpers ------------------------------ */

/** "07:30" -> 450. Returns null when the text is not a valid HH:MM time. */
export function toMinutes(hhmm) {
  if (typeof hhmm !== "string") return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** 450 -> "07:30" */
export function fromMinutes(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
}

/** "2026-12-06" -> Date at local midnight (avoids the UTC off-by-one bug). */
export function parseYMD(str) {
  const [y, m, d] = String(str).split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Date -> "2026-12-06" using LOCAL time. */
export function ymd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(date, n) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + n);
  return d;
}

export function isValidYMD(str) {
  if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  return ymd(parseYMD(str)) === str;
}

/** Monday of the week that contains the given date. */
export function weekStart(dateStr) {
  const d = parseYMD(dateStr);
  const diff = (d.getDay() + 6) % 7; // Monday = 0
  return ymd(addDays(d, -diff));
}

function overlap(a1, a2, b1, b2) {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}

/* ------------------------------ settings ------------------------------ */

/** Merges saved settings with defaults and repairs anything invalid. */
export function normalizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS, ...(raw || {}) };
  const req = Number(s.requiredHours);
  s.requiredHours = Number.isFinite(req) && req > 0 ? req : DEFAULT_SETTINGS.requiredHours;

  for (const key of ["officialTimeIn", "officialTimeOut", "graceUntil", "lunchStart", "lunchEnd"]) {
    if (toMinutes(s[key]) === null) s[key] = DEFAULT_SETTINGS[key];
  }
  const half = Number(s.halfDayMaxHours);
  s.halfDayMaxHours = Number.isFinite(half) && half >= 0 ? half : DEFAULT_SETTINGS.halfDayMaxHours;

  const days = Array.isArray(s.workingDays) ? s.workingDays : DEFAULT_SETTINGS.workingDays;
  s.workingDays = [...new Set(days.map(Number).filter((n) => n >= 0 && n <= 6))].sort();

  s.holidays = (Array.isArray(s.holidays) ? s.holidays : [])
    .filter((h) => h && isValidYMD(h.date))
    .map((h) => ({ date: h.date, name: String(h.name || "").slice(0, 80) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  s.countEarlyArrival = Boolean(s.countEarlyArrival);
  s.countOvertime = Boolean(s.countOvertime);
  s.startDate = isValidYMD(s.startDate) ? s.startDate : "";
  s.supervisorName = String(s.supervisorName || "");
  return s;
}

/** Credited minutes in one full, on-time duty day (default 9 h = 540). */
export function expectedDailyMinutes(s) {
  const a = toMinutes(s.officialTimeIn);
  const b = toMinutes(s.officialTimeOut);
  if (a === null || b === null || b <= a) return 0;
  const lunch = overlap(a, b, toMinutes(s.lunchStart), toMinutes(s.lunchEnd));
  return Math.max(0, b - a - lunch);
}

export function isHoliday(dateStr, s) {
  return s.holidays.find((h) => h.date === dateStr) || null;
}

export function isWorkingDay(dateStr, s) {
  if (isHoliday(dateStr, s)) return false;
  return s.workingDays.includes(parseYMD(dateStr).getDay());
}

/* ------------------------------ one attendance record ------------------------------ */

/**
 * Calculates everything for ONE record.
 * rec: { date, timeIn, timeOut, statusMode }   statusMode = "auto" | one of STATUSES
 * Returns { status, lateMinutes, renderedMinutes, counted, issues[] }
 */
export function computeRecord(rec, settings) {
  const s = settings;
  const mode = rec.statusMode || "auto";
  const out = { status: "", lateMinutes: 0, renderedMinutes: 0, counted: false, issues: [] };

  if (mode === "Absent") {
    out.status = "Absent";
    return out;
  }

  const inM = toMinutes(rec.timeIn);
  const outM = toMinutes(rec.timeOut);
  const offIn = toMinutes(s.officialTimeIn);
  const offOut = toMinutes(s.officialTimeOut);
  const grace = toMinutes(s.graceUntil);
  const lunchS = toMinutes(s.lunchStart);
  const lunchE = toMinutes(s.lunchEnd);

  // Late minutes (shown even for incomplete records, but only totalled when counted)
  if (inM !== null && inM > grace && inM > offIn) out.lateMinutes = inM - offIn;

  if (mode === "Incomplete" || inM === null || outM === null) {
    out.status = "Incomplete";
    if (inM === null && outM === null) out.issues.push("No time in or time out recorded.");
    else if (outM === null) out.issues.push("Time out is missing, so this day is not counted yet.");
    else if (inM === null) out.issues.push("Time in is missing, so this day is not counted yet.");
    return out;
  }

  if (outM <= inM) {
    out.status = "Incomplete";
    out.issues.push("Time out must be later than time in.");
    return out;
  }

  // Actual rendered time
  const start = s.countEarlyArrival ? inM : Math.max(inM, offIn);
  const end = s.countOvertime ? outM : Math.min(outM, offOut);
  let rendered = 0;
  if (end > start) rendered = end - start - overlap(start, end, lunchS, lunchE);

  if (rendered <= 0) {
    out.status = "Incomplete";
    out.issues.push("No creditable time falls inside the duty schedule.");
    return out;
  }

  out.renderedMinutes = rendered;
  out.counted = true;

  if (mode === "auto") {
    if (rendered <= s.halfDayMaxHours * 60) out.status = "Half Day";
    else if (out.lateMinutes > 0) out.status = "Late";
    else out.status = "Present";
  } else {
    out.status = mode; // the student chose Present / Late / Half Day manually
  }
  return out;
}

/** Adds a .calc property to each record. */
export function withCalc(records, settings) {
  return records.map((r) => ({ ...r, calc: computeRecord(r, settings) }));
}

/* ------------------------------ totals & estimates ------------------------------ */

/**
 * items: records that already have .calc (see withCalc).
 * now:   injectable for testing.
 */
export function summarize(items, settings, now = new Date()) {
  const s = settings;
  const requiredMinutes = Math.round(s.requiredHours * 60);
  let renderedMinutes = 0;
  let lateMinutes = 0;
  let countedDays = 0;
  let lateDays = 0;
  let halfDays = 0;
  let absences = 0;
  let incomplete = 0;

  for (const it of items) {
    const c = it.calc;
    if (c.counted) {
      renderedMinutes += c.renderedMinutes;
      lateMinutes += c.lateMinutes;
      countedDays += 1;
      if (c.lateMinutes > 0) lateDays += 1;
      if (c.status === "Half Day") halfDays += 1;
    } else if (c.status === "Absent") absences += 1;
    else if (c.status === "Incomplete") incomplete += 1;
  }

  const remainingMinutes = Math.max(0, requiredMinutes - renderedMinutes);
  const percent = requiredMinutes > 0 ? Math.min(100, (renderedMinutes / requiredMinutes) * 100) : 0;

  return {
    requiredMinutes,
    renderedMinutes,
    remainingMinutes,
    lateMinutes,
    countedDays,
    lateDays,
    halfDays,
    absences,
    incomplete,
    percent,
    completed: remainingMinutes === 0 && requiredMinutes > 0,
    estimate: estimateCompletion(remainingMinutes, items, s, now),
  };
}

/**
 * How many duty days are left, and on which date will the student finish?
 * Weekends / non-working days / holidays are skipped. Days are counted from
 * today (if today is not recorded yet and the shift is not over) or tomorrow.
 */
export function estimateCompletion(remainingMinutes, items, settings, now = new Date()) {
  const s = settings;
  const daily = expectedDailyMinutes(s);
  const result = {
    dailyMinutes: daily,
    remainingDays: 0,
    fullDays: 0,
    extraMinutes: 0,
    completionDate: null,
  };
  if (remainingMinutes <= 0 || daily <= 0) return result;

  result.remainingDays = Math.ceil(remainingMinutes / daily);
  result.fullDays = Math.floor(remainingMinutes / daily);
  result.extraMinutes = remainingMinutes - result.fullDays * daily;

  if (s.workingDays.length === 0) return result;

  const today = ymd(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const hasToday = items.some((i) => i.date === today && i.calc.counted);
  let cursor = parseYMD(today);
  if (hasToday || nowMin >= toMinutes(s.officialTimeOut)) cursor = addDays(cursor, 1);
  if (s.startDate) {
    const sd = parseYMD(s.startDate);
    if (sd > cursor) cursor = sd;
  }

  let counted = 0;
  for (let i = 0; i < 3650; i++) {
    if (isWorkingDay(ymd(cursor), s)) counted += 1;
    if (counted === result.remainingDays) {
      result.completionDate = ymd(cursor);
      break;
    }
    cursor = addDays(cursor, 1);
  }
  return result;
}

/**
 * Groups COUNTED records by "day", "week" (Monday start) or "month".
 * Returns [{ key, minutes, lateMinutes, days }] sorted oldest -> newest.
 */
export function aggregate(items, period) {
  const map = new Map();
  for (const it of items) {
    if (!it.calc.counted) continue;
    const key =
      period === "week" ? weekStart(it.date) : period === "month" ? it.date.slice(0, 7) : it.date;
    const row = map.get(key) || { key, minutes: 0, lateMinutes: 0, days: 0 };
    row.minutes += it.calc.renderedMinutes;
    row.lateMinutes += it.calc.lateMinutes;
    row.days += 1;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/* ------------------------------ formatting ------------------------------ */

/** 475 -> "7 h 55 m" */
export function fmtDuration(minutes) {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} m`;
  if (r === 0) return `${h} h`;
  return `${h} h ${r} m`;
}

/** 475 -> 7.92  (decimal hours, 2 places, trailing zeros trimmed) */
export function hoursDecimal(minutes) {
  return Number((minutes / 60).toFixed(2));
}
