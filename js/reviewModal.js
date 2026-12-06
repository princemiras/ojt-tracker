/* =====================================================================
   js/reviewModal.js  —  "Review detected attendance"
   ---------------------------------------------------------------------
   Shows what was read from the logbook / DTR picture. NOTHING is saved
   or credited until the student presses "Save selected records". Every
   date and time can be corrected first.
   Saved records go to "previousRecords" (days worked before the app).
   ===================================================================== */
import { state } from "./store.js";
import { computeRecord, isValidYMD, fmtDuration, hoursDecimal, toMinutes } from "./calc.js";
import { esc, todayStr, fmtDate, friendlyError } from "./utils.js";
import { icon } from "./icons.js";
import { openModal, toast, statusBadge } from "./ui.js";
import * as dbApi from "./db.js";

/**
 * groups: [{ label, imageUrl, rows: [{ date, timeIn, timeOut, check[] }] }]
 * options.onClose(): called when the pop-up closes (use it to free picture URLs)
 */
export function openReviewModal({ groups, onClose }) {
  const body = groups
    .map(
      (g, gi) => `
      <section class="rv-group" data-group="${gi}">
        <header>
          <button type="button" class="rv-img" data-zoom="${gi}" aria-label="Enlarge picture">
            ${g.imageUrl ? `<img src="${esc(g.imageUrl)}" alt="" />` : icon("image", 24)}
          </button>
          <div><strong>${esc(g.label)}</strong><p class="muted small">${g.rows.length} day${g.rows.length === 1 ? "" : "s"} detected</p></div>
        </header>
        <div class="rv-rows">${g.rows.map((r) => rowHtml(r)).join("")}</div>
      </section>`
    )
    .join("");

  const m = openModal({
    title: "Review detected attendance",
    size: "lg",
    onClose,
    body: `
      <div class="note note-warn">${icon("alert", 18)}<span><strong>Please check every row against your picture.</strong>
        The reader can make mistakes, especially with handwriting. Hours are credited only for the rows you keep ticked and save.</span></div>
      ${body}
      <div class="rv-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-add-row>${icon("plus", 16)} Add a missing day</button>
      </div>
      <p class="form-error" data-error role="alert" hidden></p>
      <div class="rv-footer">
        <span class="muted" data-summary></span>
        <div class="form-actions">
          <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
          <button type="button" class="btn btn-primary" data-save>${icon("check", 18)} <span>Save selected records</span></button>
        </div>
      </div>`,
  });

  const root = m.body;
  const errorEl = root.querySelector("[data-error]");
  const summary = root.querySelector("[data-summary]");
  const saveBtn = root.querySelector("[data-save]");

  /** Reads one row element, returns its values and calculation. */
  function evaluate(el) {
    const v = {
      date: el.querySelector("[data-date]").value,
      timeIn: el.querySelector("[data-in]").value,
      timeOut: el.querySelector("[data-out]").value,
      statusMode: "auto",
      remarks: "From logbook picture",
    };
    const problems = [];
    let blocked = false;
    if (!isValidYMD(v.date)) {
      problems.push("Enter a valid date.");
      blocked = true;
    } else if (v.date > todayStr()) {
      problems.push("This date is in the future.");
      blocked = true;
    } else {
      const existing = state.records.find((r) => r.date === v.date);
      if (existing) {
        problems.push(`Already recorded (${existing.source === "previous" ? "previous record" : "daily attendance"}).`);
        blocked = true;
      }
    }
    const a = toMinutes(v.timeIn);
    const b = toMinutes(v.timeOut);
    if (a !== null && b !== null && b <= a) {
      problems.push("Time out must be later than time in.");
      blocked = true;
    }
    // the same date twice inside this pop-up
    const same = [...root.querySelectorAll(".review-row")].filter(
      (other) => other !== el && other.querySelector("[data-date]").value === v.date && other.querySelector("[data-inc]").checked
    );
    if (v.date && same.length && el.querySelector("[data-inc]").checked) {
      problems.push("The same date appears twice in this list.");
      blocked = true;
    }
    return { v, calc: computeRecord(v, state.settings), problems, blocked };
  }

  function refreshRow(el) {
    const { calc, problems, blocked } = evaluate(el);
    const inc = el.querySelector("[data-inc]");
    el.classList.toggle("blocked", blocked);
    if (blocked && inc.checked && problems.some((p) => p.startsWith("Already"))) inc.checked = false;
    inc.disabled = problems.some((p) => p.startsWith("Already"));

    const result = el.querySelector("[data-result]");
    const parts = [];
    if (calc.counted) {
      parts.push(
        `${statusBadge(calc.status)} <strong>${fmtDuration(calc.renderedMinutes)}</strong> <span class="muted small">(${hoursDecimal(
          calc.renderedMinutes
        )} h)</span>${calc.lateMinutes ? ` <span class="text-red small">late ${fmtDuration(calc.lateMinutes)}</span>` : ""}`
      );
    } else {
      parts.push(`${statusBadge("Incomplete")} <span class="muted small">will not be counted</span>`);
    }
    problems.forEach((p) => parts.push(`<span class="rv-problem">${icon("alert", 14)} ${esc(p)}</span>`));
    result.innerHTML = parts.join("<br>");
  }

  function refreshAll() {
    const rows = [...root.querySelectorAll(".review-row")];
    rows.forEach(refreshRow);
    const ready = rows.filter((r) => r.querySelector("[data-inc]").checked && !evaluate(r).blocked);
    const minutes = ready.reduce((sum, r) => {
      const c = evaluate(r).calc;
      return sum + (c.counted ? c.renderedMinutes : 0);
    }, 0);
    summary.textContent = `${ready.length} selected · ${fmtDuration(minutes)} (${hoursDecimal(minutes)} h) will be credited`;
    saveBtn.disabled = ready.length === 0;
  }

  root.addEventListener("input", () => {
    errorEl.hidden = true;
    refreshAll();
  });
  root.addEventListener("change", refreshAll);
  refreshAll();

  root.querySelector("[data-cancel]").addEventListener("click", m.close);

  root.querySelectorAll("[data-zoom]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const g = groups[Number(btn.dataset.zoom)];
      if (!g.imageUrl) return;
      const z = openModal({ title: g.label, size: "lg", body: `<img class="rv-big" src="${esc(g.imageUrl)}" alt="" />` });
      z.el.style.zIndex = 120;
    })
  );

  root.querySelector("[data-add-row]").addEventListener("click", () => {
    const holder = root.querySelector(".rv-group:last-of-type .rv-rows");
    if (!holder) return;
    holder.insertAdjacentHTML("beforeend", rowHtml({ date: "", timeIn: "", timeOut: "", check: ["added by you"] }));
    refreshAll();
  });

  saveBtn.addEventListener("click", async () => {
    const rows = [...root.querySelectorAll(".review-row")].filter((r) => r.querySelector("[data-inc]").checked);
    saveBtn.disabled = true;
    saveBtn.classList.add("loading");
    let saved = 0;
    const failed = [];
    for (const el of rows) {
      const { v, calc, blocked } = evaluate(el);
      if (blocked) {
        failed.push(v.date || "(no date)");
        continue;
      }
      try {
        await dbApi.saveRecord(state.user.uid, "previous", { ...v, ...calc }, null);
        saved++;
        el.remove();
      } catch (err) {
        failed.push(`${fmtDate(v.date)}: ${friendlyError(err)}`);
      }
    }
    saveBtn.classList.remove("loading");
    if (saved) toast(`${saved} record${saved === 1 ? "" : "s"} saved. Totals updated.`, "success");
    if (failed.length) {
      errorEl.textContent = `Not saved: ${failed.join(" · ")}`;
      errorEl.hidden = false;
      refreshAll();
    } else {
      m.close();
    }
  });
  return m;
}

function rowHtml(r) {
  const checks = (r.check || []).map((c) => `<span class="rv-chip">${esc(c)}</span>`).join("");
  return `
    <div class="review-row">
      <label class="rv-include"><input type="checkbox" data-inc ${r.date ? "checked" : ""} aria-label="Include this day" /></label>
      <div class="rv-fields">
        <label>Date<input type="date" data-date value="${esc(r.date)}" max="${todayStr()}" /></label>
        <label>Time in<input type="time" data-in value="${esc(r.timeIn)}" /></label>
        <label>Time out<input type="time" data-out value="${esc(r.timeOut)}" /></label>
      </div>
      <div class="rv-result" data-result></div>
      ${checks ? `<div class="rv-chips">${checks}</div>` : ""}
    </div>`;
}
