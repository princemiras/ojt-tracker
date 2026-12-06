/* =====================================================================
   js/logbookParser.js  —  turns OCR text from a logbook / DTR picture
   into candidate attendance rows.  Pure functions: no DOM, no Firebase.
   ---------------------------------------------------------------------
   The result is only a SUGGESTION. The student must review and confirm
   every row before any hours are credited (see reviewModal.js).

   Understood date formats (examples)
     Nov 3, 2026 · November 3 · 3 Nov 2026 · 11/03/2026 · 11-3-26
     2026-11-03 · 11/03 (month/day, only at the start of a line)
   Understood time formats
     7:00 · 07:00 AM · 5:00PM · 17:00 · 7.05 · 8am
   A line with 2 times  = time in, time out.
   A line with 4 times  = AM in, AM out, PM in, PM out  (first and last are used).
   ===================================================================== */
import { isValidYMD, ymd, parseYMD, toMinutes, fromMinutes } from "./calc.js";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";

const pad = (n) => String(n).padStart(2, "0");
const monthIndex = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

function fullYear(y) {
  const n = Number(y);
  return n < 100 ? 2000 + n : n;
}

/**
 * Finds the first date in a line.
 * Returns { month, day, year|null, start, end, ambiguous } or null.
 */
function findDate(line) {
  let m;

  // 2026-11-03
  m = /\b(20\d{2})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/.exec(line);
  if (m) return { year: +m[1], month: +m[2], day: +m[3], start: m.index, end: m.index + m[0].length, ambiguous: false };

  // Nov 3, 2026   /   November 3rd
  m = new RegExp(`\\b${MONTH_RE}\\s*(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4}))?\\b`, "i").exec(line);
  if (m) return { year: m[3] ? +m[3] : null, month: monthIndex(m[1]), day: +m[2], start: m.index, end: m.index + m[0].length, ambiguous: false };

  // 3 Nov 2026
  m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*${MONTH_RE}(?:\\s*,?\\s*(\\d{4}))?\\b`, "i").exec(line);
  if (m) return { year: m[3] ? +m[3] : null, month: monthIndex(m[2]), day: +m[1], start: m.index, end: m.index + m[0].length, ambiguous: false };

  // 11/03/2026  or  11-3-26  (month first; day first only when the first number is above 12)
  m = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})\b/.exec(line);
  if (m) {
    let a = +m[1];
    let b = +m[2];
    let ambiguous = a <= 12 && b <= 12 && a !== b;
    let month = a;
    let day = b;
    if (a > 12 && b <= 12) {
      month = b;
      day = a;
      ambiguous = false;
    }
    return { year: fullYear(m[3]), month, day, start: m.index, end: m.index + m[0].length, ambiguous };
  }

  // 11/03 at the start of the line (no year)
  m = /^\s*(\d{1,2})[\/\-](\d{1,2})(?![\d:.\/\-])/.exec(line);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    const dayFirst = a > 12 && b <= 12;
    return {
      year: null,
      month: dayFirst ? b : a,
      day: dayFirst ? a : b,
      start: m.index,
      end: m.index + m[0].length,
      ambiguous: !dayFirst && a <= 12 && b <= 12 && a !== b,
    };
  }
  return null;
}

/** All time-looking pieces in a line, left to right. */
function findTimes(text) {
  const out = [];
  const re = /(\d{1,2})\s*[:.;]\s*(\d{2})\s*([ap])?\.?\s*(m)?\b|\b(\d{1,2})\s*([ap])\.?\s*m\b/gi;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) {
      const mer = m[3] && (m[4] || /[ap]/i.test(m[3])) ? m[3].toLowerCase() : null;
      out.push({ h: +m[1], min: +m[2], mer });
    } else {
      out.push({ h: +m[5], min: 0, mer: m[6].toLowerCase() });
    }
  }
  return out.filter((t) => t.min <= 59 && t.h <= 24);
}

/**
 * Converts a raw time to minutes since midnight.
 * Without AM/PM we guess from the role: a time IN is normally morning, a time OUT afternoon.
 * Returns { minutes, guessed }.
 */
function toMinutesGuess(t, role) {
  let h = t.h;
  if (t.mer === "a") {
    if (h === 12) h = 0;
    return { minutes: h * 60 + t.min, guessed: false };
  }
  if (t.mer === "p") {
    if (h < 12) h += 12;
    return { minutes: h * 60 + t.min, guessed: false };
  }
  if (h >= 13) return { minutes: h * 60 + t.min, guessed: false }; // already 24-hour
  let guessed = true;
  if (role === "in") {
    if (h >= 1 && h <= 5) h += 12; // 1-5 as a time in means afternoon
  } else if (h >= 1 && h <= 9) {
    h += 12; // 1-9 as a time out means PM; 10-12 stay as written
  }
  return { minutes: h * 60 + t.min, guessed };
}

/**
 * Main entry point.
 * text: the OCR output.   options: { defaultYear, today ("YYYY-MM-DD") }
 * Returns rows: [{ date, timeIn, timeOut, check: [reasons], raw }]
 */
export function parseLogbookText(text, options = {}) {
  const today = options.today || ymd(new Date());
  const defaultYear = options.defaultYear || Number(today.slice(0, 4));
  const lines = String(text || "")
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/[|_]/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const rows = [];
  let last = null;

  for (const line of lines) {
    const d = findDate(line);
    if (!d) {
      // a time-only line right after a date line (OCR sometimes splits a row in two)
      const times = findTimes(line);
      if (last && times.length && !last.timeOut && last._times.length < 4) {
        last._times.push(...times);
        last.raw += " | " + line;
      }
      continue;
    }

    let year = d.year;
    let guessedYear = false;
    if (year === null) {
      year = defaultYear;
      guessedYear = true;
    }
    let date = `${year}-${pad(d.month)}-${pad(d.day)}`;
    if (!isValidYMD(date)) continue;
    // no year written and the date would be in the future -> it must be last year
    if (guessedYear && date > today) {
      date = `${year - 1}-${pad(d.month)}-${pad(d.day)}`;
      if (!isValidYMD(date)) continue;
    }

    const rest = line.slice(0, d.start) + " " + line.slice(d.end);
    const row = { date, raw: line, _times: findTimes(rest), _flags: { guessedYear, ambiguous: d.ambiguous } };
    rows.push(row);
    last = row;
  }

  const result = rows.map((r) => {
    const check = [];
    let timeIn = "";
    let timeOut = "";
    const t = r._times;
    if (t.length >= 1) {
      const a = toMinutesGuess(t[0], "in");
      timeIn = fromMinutes(a.minutes % 1440);
      if (a.guessed) check.push("AM/PM guessed");
    }
    if (t.length >= 2) {
      const b = toMinutesGuess(t[t.length - 1], "out");
      timeOut = fromMinutes(b.minutes % 1440);
      if (b.guessed) check.push("AM/PM guessed");
      if (toMinutes(timeOut) <= toMinutes(timeIn)) {
        check.push("time out is not after time in");
      }
    }
    if (t.length === 0) check.push("no times found");
    else if (t.length === 1) check.push("only one time found");
    if (r._flags.guessedYear) check.push("year guessed");
    if (r._flags.ambiguous) check.push("check month/day order");
    return { date: r.date, timeIn, timeOut, check: [...new Set(check)], raw: r.raw };
  });

  // one row per date: keep the most complete one
  const byDate = new Map();
  for (const r of result) {
    const prev = byDate.get(r.date);
    const score = (x) => (x.timeIn ? 1 : 0) + (x.timeOut ? 1 : 0);
    if (!prev || score(r) > score(prev)) byDate.set(r.date, r);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Earliest and latest date among the rows, or null. */
export function dateSpan(rows) {
  if (!rows.length) return null;
  const dates = rows.map((r) => r.date).sort();
  return { from: dates[0], to: dates[dates.length - 1] };
}
