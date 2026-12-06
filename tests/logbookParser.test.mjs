import test from "node:test";
import assert from "node:assert/strict";
import { parseLogbookText, dateSpan } from "../js/logbookParser.js";

const opts = { today: "2026-12-06", defaultYear: 2026 };

test("month-name dates with AM/PM times", () => {
  const rows = parseLogbookText("Nov 3, 2026   7:00 AM   5:00 PM\nNovember 4 2026 8:05AM 5:00PM", opts);
  assert.deepEqual(rows.map((r) => [r.date, r.timeIn, r.timeOut]), [
    ["2026-11-03", "07:00", "17:00"],
    ["2026-11-04", "08:05", "17:00"],
  ]);
  assert.deepEqual(rows[0].check, []);
});

test("numeric dates, month first", () => {
  const rows = parseLogbookText("11/03/2026 7:00 AM 5:00 PM\n11-5-26 07:30 17:00", opts);
  assert.equal(rows[0].date, "2026-11-03");
  assert.equal(rows[1].date, "2026-11-05");
  assert.equal(rows[1].timeIn, "07:30");
  assert.equal(rows[1].timeOut, "17:00");
});

test("day-first when the first number is above 12", () => {
  const rows = parseLogbookText("25/11/2026 7:00 AM 5:00 PM", opts);
  assert.equal(rows[0].date, "2026-11-25");
});

test("day-month-name order and ISO dates", () => {
  const rows = parseLogbookText("3 Nov 2026 7:00 AM 5:00 PM\n2026-11-04 7:00 AM 5:00 PM", opts);
  assert.deepEqual(rows.map((r) => r.date), ["2026-11-03", "2026-11-04"]);
});

test("DTR with 4 times uses first and last (lunch ignored)", () => {
  const rows = parseLogbookText("Nov 3, 2026 7:00 12:00 1:00 5:00", opts);
  assert.equal(rows[0].timeIn, "07:00");
  assert.equal(rows[0].timeOut, "17:00");
});

test("times without AM/PM are guessed and flagged", () => {
  const rows = parseLogbookText("Nov 3, 2026 7:00 5:00", opts);
  assert.equal(rows[0].timeIn, "07:00");
  assert.equal(rows[0].timeOut, "17:00");
  assert.ok(rows[0].check.includes("AM/PM guessed"));
});

test("missing year is guessed; future dates roll back a year", () => {
  const rows = parseLogbookText("Nov 3 7:00 AM 5:00 PM\nDec 20 7:00 AM 5:00 PM", opts);
  assert.deepEqual(rows.map((r) => r.date), ["2025-12-20", "2026-11-03"]); // sorted by date
  assert.ok(rows[1].check.includes("year guessed"));
});

test("OCR noise: pipes, semicolon, dots in times", () => {
  const rows = parseLogbookText("| Nov 3, 2026 | 7;00 AM | 5.00 PM |", opts);
  assert.equal(rows[0].timeIn, "07:00");
  assert.equal(rows[0].timeOut, "17:00");
});

test("a row split over two lines is joined", () => {
  const rows = parseLogbookText("Nov 3, 2026\n7:00 AM 5:00 PM", opts);
  assert.equal(rows[0].timeIn, "07:00");
  assert.equal(rows[0].timeOut, "17:00");
});

test("date with only one time is flagged", () => {
  const rows = parseLogbookText("Nov 3, 2026 7:00 AM", opts);
  assert.equal(rows[0].timeOut, "");
  assert.ok(rows[0].check.includes("only one time found"));
});

test("invalid dates are ignored; duplicates keep the most complete row", () => {
  const rows = parseLogbookText("Feb 31, 2026 7:00 AM 5:00 PM\nNov 3, 2026 7:00 AM\nNov 3, 2026 7:00 AM 5:00 PM", opts);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].timeOut, "17:00");
});

test("dateSpan", () => {
  const rows = parseLogbookText("Nov 5, 2026 7:00 AM 5:00 PM\nNov 3, 2026 7:00 AM 5:00 PM", opts);
  assert.deepEqual(dateSpan(rows), { from: "2026-11-03", to: "2026-11-05" });
  assert.equal(dateSpan([]), null);
});

test("empty / garbage text gives no rows", () => {
  assert.deepEqual(parseLogbookText("", opts), []);
  assert.deepEqual(parseLogbookText("hello world 12345", opts), []);
});
