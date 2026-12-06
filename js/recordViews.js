/* =====================================================================
   js/recordViews.js  —  how a record looks (table row, mobile card,
   details pop-up) plus the View / Edit / Delete actions.
   ===================================================================== */
import { state } from "./store.js";
import { fmtDuration, hoursDecimal } from "./calc.js";
import { esc, fmtDate, fmtWeekday, fmt12, delegate, friendlyError } from "./utils.js";
import { icon } from "./icons.js";
import { statusBadge, evidenceThumbs, bindEvidenceClicks, confirmDialog, openModal, toast } from "./ui.js";
import { openRecordModal } from "./recordForm.js";
import * as dbApi from "./db.js";

const SOURCE_TAG = {
  daily: '<span class="tag">Daily</span>',
  previous: '<span class="tag tag-alt">Previous</span>',
};

function lateText(r) {
  return r.calc.lateMinutes > 0 ? fmtDuration(r.calc.lateMinutes) : "—";
}

function renderedText(r) {
  return r.calc.counted
    ? `${fmtDuration(r.calc.renderedMinutes)} <span class="muted small">(${hoursDecimal(r.calc.renderedMinutes)} h)</span>`
    : `<span class="muted">Not counted</span>`;
}

function actionButtons(r) {
  return `
    <div class="row-actions">
      <button type="button" class="icon-btn" data-act="view" data-id="${esc(r.id)}" aria-label="View details">${icon("eye", 18)}</button>
      <button type="button" class="icon-btn" data-act="edit" data-id="${esc(r.id)}" aria-label="Edit record">${icon("edit", 18)}</button>
      <button type="button" class="icon-btn danger" data-act="delete" data-id="${esc(r.id)}" aria-label="Delete record">${icon("trash", 18)}</button>
    </div>`;
}

/** <tr> for the desktop table. */
export function recordRow(r) {
  return `
    <tr>
      <td><strong>${esc(fmtDate(r.date))}</strong><div class="muted small">${esc(fmtWeekday(r.date))} ${SOURCE_TAG[r.source]}</div></td>
      <td>${esc(fmt12(r.timeIn))}</td>
      <td>${esc(fmt12(r.timeOut))}</td>
      <td>${lateText(r)}</td>
      <td>${renderedText(r)}</td>
      <td>${statusBadge(r.calc.status)}</td>
      <td class="remarks-cell">${r.remarks ? esc(r.remarks) : '<span class="muted">—</span>'}</td>
      <td>${evidenceThumbs(r.date)}</td>
      <td>${actionButtons(r)}</td>
    </tr>`;
}

/** Card for phones. */
export function recordCard(r) {
  return `
    <article class="rec-card">
      <header>
        <div>
          <strong>${esc(fmtDate(r.date))}</strong>
          <div class="muted small">${esc(fmtWeekday(r.date))} ${SOURCE_TAG[r.source]}</div>
        </div>
        ${statusBadge(r.calc.status)}
      </header>
      <dl>
        <div><dt>Time In</dt><dd>${esc(fmt12(r.timeIn))}</dd></div>
        <div><dt>Time Out</dt><dd>${esc(fmt12(r.timeOut))}</dd></div>
        <div><dt>Late</dt><dd>${lateText(r)}</dd></div>
        <div><dt>Credited</dt><dd>${renderedText(r)}</dd></div>
      </dl>
      ${r.remarks ? `<p class="rec-remarks">${esc(r.remarks)}</p>` : ""}
      <footer>
        <div>${evidenceThumbs(r.date)}</div>
        ${actionButtons(r)}
      </footer>
    </article>`;
}

/** Read-only details pop-up. */
export function openRecordDetails(r) {
  const issues = r.calc.issues.map((i) => `<p class="issue">${icon("alert", 14)} ${esc(i)}</p>`).join("");
  const m = openModal({
    title: `Attendance · ${fmtDate(r.date)}`,
    body: `
      <dl class="detail-list">
        <div><dt>Type</dt><dd>${r.source === "previous" ? "Previous OJT record" : "Daily attendance"}</dd></div>
        <div><dt>Status</dt><dd>${statusBadge(r.calc.status)}</dd></div>
        <div><dt>Time In</dt><dd>${esc(fmt12(r.timeIn))}</dd></div>
        <div><dt>Time Out</dt><dd>${esc(fmt12(r.timeOut))}</dd></div>
        <div><dt>Late duration</dt><dd>${r.calc.lateMinutes > 0 ? fmtDuration(r.calc.lateMinutes) : "None"}</dd></div>
        <div><dt>Rendered hours</dt><dd>${renderedText(r)}</dd></div>
        <div><dt>Counted in total</dt><dd>${r.calc.counted ? "Yes" : "No"}</dd></div>
        <div><dt>Remarks</dt><dd>${r.remarks ? esc(r.remarks) : "—"}</dd></div>
        <div><dt>Uploaded evidence</dt><dd>${evidenceThumbs(r.date, { size: "lg" })}</dd></div>
      </dl>
      ${issues}
      <div class="form-actions">
        <button type="button" class="btn btn-ghost" data-close-modal>Close</button>
        <button type="button" class="btn btn-primary" data-edit>${icon("edit", 16)} Edit</button>
      </div>`,
  });
  bindEvidenceClicks(m.body);
  m.body.querySelector("[data-close-modal]").addEventListener("click", m.close);
  m.body.querySelector("[data-edit]").addEventListener("click", () => {
    m.close();
    openRecordModal(r);
  });
}

export async function deleteRecordFlow(r) {
  const ok = await confirmDialog({
    title: "Delete this record?",
    message: `The ${r.source === "previous" ? "previous OJT" : "attendance"} record for ${fmtDate(
      r.date
    )} will be removed and your totals will be recalculated. This cannot be undone.`,
    confirmText: "Delete record",
    danger: true,
  });
  if (!ok) return;
  try {
    await dbApi.deleteRecord(r.source, r.id);
    toast("Record deleted. Totals updated.", "success");
  } catch (err) {
    toast(friendlyError(err), "error");
  }
}

/** Wires the view / edit / delete / evidence buttons inside `root`. Call once per page. */
export function bindRecordActions(root) {
  bindEvidenceClicks(root);
  delegate(root, "click", "[data-act]", (e, el) => {
    const act = el.dataset.act;
    if (act === "evidence") return; // handled by bindEvidenceClicks
    const record = state.records.find((r) => r.id === el.dataset.id);
    if (!record) return;
    if (act === "view") openRecordDetails(record);
    else if (act === "edit") openRecordModal(record);
    else if (act === "delete") deleteRecordFlow(record);
  });
}
