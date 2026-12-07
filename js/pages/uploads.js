/* =====================================================================
   js/pages/uploads.js  —  Logbook / DTR Uploads
   Pictures are SUPPORTING EVIDENCE ONLY. Uploading never adds hours.
   ===================================================================== */
import { state } from "../store.js";
import { isValidYMD } from "../calc.js";
import { esc, fmtDate, fmtBytes, todayStr, delegate, friendlyError, pluralize } from "../utils.js";
import { icon } from "../icons.js";
import { toast, openModal, confirmDialog, openLightbox, emptyState } from "../ui.js";
import {
  ACCEPT,
  validateFile,
  uploadLogbookImage,
  replaceLogbookImage,
  deleteLogbookImage,
  getFullImageUrl,
} from "../storageService.js";
import * as dbApi from "../db.js";
import { openReader, preloadReader } from "../ocr.js";
import { parseLogbookText, dateSpan } from "../logbookParser.js";
import { openReviewModal } from "../reviewModal.js";

let pending = []; // [{ file, url }]
let busy = false;
let autoScanOld = null; // set by mount(): reads old pictures that have no dates yet, by itself

function sortedUploads() {
  return [...state.uploads].sort((a, b) => {
    const byDate = (b.dateFrom || "").localeCompare(a.dateFrom || "");
    if (byDate) return byDate;
    const ta = a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : 0;
    const tb = b.createdAt && b.createdAt.toMillis ? b.createdAt.toMillis() : 0;
    return tb - ta;
  });
}

function coverageText(u) {
  if (!u.dateFrom) return "Date not set";
  return u.dateTo && u.dateTo !== u.dateFrom ? `${fmtDate(u.dateFrom)} – ${fmtDate(u.dateTo)}` : fmtDate(u.dateFrom);
}

function encodedCount(u) {
  if (!u.dateFrom) return 0;
  const to = u.dateTo || u.dateFrom;
  return state.records.filter((r) => r.date >= u.dateFrom && r.date <= to).length;
}

function galleryHtml() {
  const list = sortedUploads();
  if (!list.length) {
    return emptyState("image", "No pictures uploaded yet", "Add photos of your logbook or DTR pages above.");
  }
  return `<div class="gallery">${list
    .map((u, i) => {
      const n = encodedCount(u);
      return `
      <article class="photo-card">
        <button type="button" class="photo-thumb" data-view="${i}" aria-label="View picture">
          ${u.thumb ? `<img src="${esc(u.thumb)}" alt="Logbook picture ${esc(coverageText(u))}" loading="lazy" />` : icon("image", 36)}
        </button>
        <div class="photo-info">
          <strong>${esc(coverageText(u))}</strong>
          ${u.remarks ? `<p>${esc(u.remarks)}</p>` : ""}
          <span class="muted small">${esc(fmtBytes(u.size))} · ${n ? pluralize(n, "record", "records") + " encoded in this range" : "not encoded yet"}</span>
          ${u.dateFrom ? "" : `<span class="rv-problem">${icon("alert", 14)} Tap “Read dates” or the edit button to set the date.</span>`}
        </div>
        <div class="photo-actions">
          <button type="button" class="btn btn-primary btn-sm" data-scan="${esc(u.id)}">${icon("zap", 16)} Read dates</button>
          <a class="icon-btn" href="#/previous${u.dateFrom ? "?date=" + encodeURIComponent(u.dateFrom) : ""}" aria-label="Encode by hand">${icon("book", 18)}</a>
          <button type="button" class="icon-btn" data-edit="${esc(u.id)}" aria-label="Edit details">${icon("edit", 18)}</button>
          <button type="button" class="icon-btn" data-replace="${esc(u.id)}" aria-label="Replace picture">${icon("upload", 18)}</button>
          <button type="button" class="icon-btn danger" data-delete="${esc(u.id)}" aria-label="Delete picture">${icon("trash", 18)}</button>
        </div>
      </article>`;
    })
    .join("")}</div>`;
}

function pendingHtml() {
  if (!pending.length) return "";
  return `<div class="pending-grid">${pending
    .map(
      (p, i) => `
      <div class="pending-item">
        <img src="${p.url}" alt="" />
        <button type="button" class="icon-btn pending-remove" data-remove="${i}" aria-label="Remove ${esc(p.file.name)}">${icon("x", 16)}</button>
        <span class="small">${esc(fmtBytes(p.file.size))}</span>
      </div>`
    )
    .join("")}</div>`;
}

function render() {
  return `
    <section class="page-head">
      <div><h2>Logbook / DTR Uploads</h2><p class="muted">Keep pictures of your logbook, DTR, or attendance sheets as proof.</p></div>
    </section>

    <div class="note note-info">${icon("info", 18)}<span><strong>Pictures never add hours by themselves.</strong> The website reads the dates and times from
      your picture and shows them to you first. Hours are credited only after you check and press <em>Save</em>.</span></div>

    <section class="card form-card">
      <h3>Add pictures</h3>
      <div class="dropzone" data-drop>
        ${icon("upload", 30)}
        <p><strong>Drag pictures here</strong> or use the buttons</p>
        <div class="dz-buttons">
          <button type="button" class="btn btn-primary" data-pick="camera">${icon("camera", 18)} Take photo</button>
          <button type="button" class="btn btn-ghost" data-pick="gallery">${icon("image", 18)} Choose from gallery</button>
        </div>
        <small class="muted">JPG, JPEG, PNG or WEBP · you can select several at once</small>
        <input type="file" data-input-camera accept="image/*" capture="environment" hidden />
        <input type="file" data-input-gallery accept="${ACCEPT}" multiple hidden />
      </div>

      <div data-pending>${pendingHtml()}</div>

      <form class="form" data-upload-form novalidate>
        <label class="toggle"><input type="checkbox" name="autoRead" checked />
          <span><strong>Read dates and times from the picture automatically</strong>
            <small>Works best on printed dates. Needs internet the first time. You always review the result before anything is saved.</small></span></label>
        <div class="field-row" data-dates>
          <div class="field"><label for="up-from">Covers from <span class="muted" data-from-hint>(optional)</span></label><input type="date" id="up-from" name="dateFrom" max="${todayStr()}" /></div>
          <div class="field"><label for="up-to">Covers until <span class="muted">(optional)</span></label><input type="date" id="up-to" name="dateTo" max="${todayStr()}" /></div>
        </div>
        <small class="field-help" data-dates-help>Leave the dates empty and the website will use the dates it reads from the picture.</small>
        <div class="field"><label for="up-remarks">Remarks <span class="muted">(optional)</span></label>
          <input type="text" id="up-remarks" name="remarks" maxlength="200" placeholder="e.g. Logbook page 3, week 1 to 2" /></div>
        <p class="form-error" data-error role="alert" hidden></p>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary btn-lg" data-submit>${icon("upload", 18)} <span>Upload &amp; read dates</span></button>
        </div>
      </form>
    </section>

    <section>
      <div class="section-head"><h3>Your pictures</h3></div>
      <div data-gallery>${galleryHtml()}</div>
    </section>
    <input type="file" data-input-replace accept="${ACCEPT}" hidden />`;
}

function clearPending() {
  pending.forEach((p) => URL.revokeObjectURL(p.url));
  pending = [];
}

export default {
  title: "Logbook / DTR Uploads",
  render,
  refresh(root) {
    root.querySelector("[data-gallery]").innerHTML = galleryHtml();
    if (autoScanOld) autoScanOld();
  },
  destroy() {
    autoScanOld = null;
    clearPending();
  },
  mount(root) {
    const form = root.querySelector("[data-upload-form]");
    const errorEl = root.querySelector("[data-error]");
    const pendingEl = root.querySelector("[data-pending]");
    const submit = root.querySelector("[data-submit]");
    const inputCamera = root.querySelector("[data-input-camera]");
    const inputGallery = root.querySelector("[data-input-gallery]");
    const inputReplace = root.querySelector("[data-input-replace]");
    const drop = root.querySelector("[data-drop]");
    let replaceTarget = null;

    // keep pictures chosen earlier if the user left and came back
    pendingEl.innerHTML = pendingHtml();

    const showError = (m) => {
      errorEl.textContent = m || "";
      errorEl.hidden = !m;
    };

    let rerun = false;
    function addFiles(fileList) {
      const problems = [];
      if (form.autoRead.checked) preloadReader();
      for (const file of fileList) {
        const problem = validateFile(file);
        if (problem) problems.push(problem);
        else pending.push({ file, url: URL.createObjectURL(file) });
      }
      pendingEl.innerHTML = pendingHtml();
      showError(problems.join(" "));
      // automatic: as soon as pictures are chosen, read + upload them (no button needed)
      if (form.autoRead.checked && pending.length) {
        if (busy) rerun = true;
        else setTimeout(() => !busy && pending.length && form.requestSubmit(), 150);
      }
    }

    delegate(root, "click", "[data-pick]", (e, btn) => {
      (btn.dataset.pick === "camera" ? inputCamera : inputGallery).click();
    });
    for (const input of [inputCamera, inputGallery]) {
      input.addEventListener("change", () => {
        addFiles(input.files);
        input.value = "";
      });
    }
    drop.addEventListener("dragover", (e) => {
      e.preventDefault();
      drop.classList.add("dragging");
    });
    drop.addEventListener("dragleave", () => drop.classList.remove("dragging"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("dragging");
      addFiles(e.dataTransfer.files);
    });

    delegate(root, "click", "[data-remove]", (e, btn) => {
      const [removed] = pending.splice(Number(btn.dataset.remove), 1);
      if (removed) URL.revokeObjectURL(removed.url);
      pendingEl.innerHTML = pendingHtml();
    });

    // when "read automatically" is off, the student must type the dates
    const autoBox = form.autoRead;
    const syncAuto = () => {
      root.querySelector("[data-from-hint]").textContent = autoBox.checked ? "(optional)" : "(required)";
      root.querySelector("[data-dates-help]").hidden = !autoBox.checked;
    };
    autoBox.addEventListener("change", syncAuto);
    syncAuto();

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      showError("");
      const auto = autoBox.checked;
      const dateFrom = form.dateFrom.value;
      const dateTo = form.dateTo.value;
      if (!pending.length) return showError("Choose at least one picture first.");
      if (!auto && !isValidYMD(dateFrom)) return showError("Enter the first date these pictures cover.");
      if (dateFrom && !isValidYMD(dateFrom)) return showError("“Covers from” is not a valid date.");
      if (dateTo && (!isValidYMD(dateTo) || (dateFrom && dateTo < dateFrom))) return showError("“Covers until” must not be before “Covers from”.");

      busy = true;
      submit.disabled = true;
      submit.classList.add("loading");
      const label = submit.querySelector("span");
      const total = pending.length;
      const remarks = form.remarks.value.trim();
      const defaultYear = Number((dateFrom || todayStr()).slice(0, 4));
      const groups = [];
      const urlsToFree = [];
      const failed = [];
      let done = 0;
      let reader = null;
      let readerError = "";

      // Pictures are processed 3 at a time (read + upload together), so many pictures stay fast.
      const items = [...pending];
      const lanes = Math.min(3, items.length);
      const found = new Array(items.length).fill(null);
      let finished = 0;
      let cursor = 0;
      const showStatus = () => (label.textContent = `Processing ${finished} of ${total} pictures…`);
      showStatus();
      if (auto) {
        try {
          reader = await openReader(null, { workers: lanes });
        } catch (err) {
          readerError = err.message || "The picture could not be read automatically.";
        }
      }
      const runLane = async () => {
        while (cursor < items.length) {
          const index = cursor++;
          const item = items[index];
          let rows = [];
          if (reader && !readerError) {
            try {
              rows = parseLogbookText(await reader.read(item.file), { defaultYear });
            } catch (err) {
              readerError = err.message || "The picture could not be read automatically.";
            }
          }
          const span = dateSpan(rows);
          const from = dateFrom || (span ? span.from : "");
          const to = dateTo || (dateFrom ? dateFrom : span ? span.to : "");
          try {
            await uploadLogbookImage(state.user.uid, item.file, { dateFrom: from, dateTo: to, remarks });
            done++;
            urlsToFree.push(item.url);
            pending = pending.filter((p) => p !== item);
            pendingEl.innerHTML = pendingHtml();
            if (rows.length) found[index] = { label: item.file.name, imageUrl: item.url, rows };
          } catch (err) {
            failed.push(friendlyError(err));
          }
          finished++;
          showStatus();
        }
      };
      await Promise.all(Array.from({ length: lanes }, runLane));
      found.forEach((g) => g && groups.push(g));
      if (reader) await reader.close().catch(() => {});

      busy = false;
      submit.disabled = false;
      submit.classList.remove("loading");
      label.textContent = "Upload & read dates";
      const freeUrls = () => urlsToFree.forEach((u) => URL.revokeObjectURL(u));

      if (rerun && pending.length) {
        rerun = false;
        setTimeout(() => !busy && pending.length && form.requestSubmit(), 300);
      }

      if (done) toast(`${pluralize(done, "picture", "pictures")} uploaded.`, "success");
      if (failed.length) showError(failed[0]);
      else form.reset();
      syncAuto();

      if (groups.length) {
        openReviewModal({ groups, onClose: freeUrls });
      } else {
        freeUrls();
        if (done && auto) {
          showError(
            readerError ||
              "No dates were found in the picture. Open “Edit” on the picture to set its dates, or encode the days by hand in Previous OJT Records."
          );
        }
      }
    });

    // read a picture that was uploaded earlier
    delegate(root, "click", "[data-scan]", async (e, btn) => {
      const u = state.uploads.find((x) => x.id === btn.dataset.scan);
      if (!u || busy) return;
      busy = true;
      btn.disabled = true;
      const original = btn.innerHTML;
      let reader = null;
      try {
        btn.textContent = "Reading…";
        const url = await getFullImageUrl(u);
        const blob = await (await fetch(url)).blob();
        const file = new File([blob], u.fileName || "logbook.jpg", { type: blob.type || "image/jpeg" });
        reader = await openReader((p) => (btn.textContent = `Reading… ${Math.round(p * 100)}%`));
        const rows = parseLogbookText(await reader.read(file), { defaultYear: Number((u.dateFrom || todayStr()).slice(0, 4)) });
        const span = dateSpan(rows);
        if (!rows.length) {
          toast("No dates could be read from this picture. Encode the days by hand instead.", "info");
        } else {
          if (!u.dateFrom && span) await dbApi.saveUploadDoc(u.id, { dateFrom: span.from, dateTo: span.to });
          const imageUrl = URL.createObjectURL(blob);
          openReviewModal({ groups: [{ label: u.fileName || "Logbook picture", imageUrl, rows }], onClose: () => URL.revokeObjectURL(imageUrl) });
        }
      } catch (err) {
        toast(friendlyError(err) || "Could not read this picture.", "error");
      } finally {
        if (reader) await reader.close().catch(() => {});
        busy = false;
        btn.disabled = false;
        btn.innerHTML = original;
      }
    });

    // AUTOMATIC: pictures uploaded earlier that still have no dates are read by themselves (once each)
    const SCANNED_KEY = "ojt-auto-scanned";
    const scannedIds = () => {
      try { return new Set(JSON.parse(localStorage.getItem(SCANNED_KEY) || "[]")); } catch { return new Set(); }
    };
    const markScanned = (id) => {
      try { const set = scannedIds(); set.add(id); localStorage.setItem(SCANNED_KEY, JSON.stringify([...set])); } catch { /* ignore */ }
    };
    let scanning = false;
    autoScanOld = async () => {
      if (scanning || busy || !state.user) return;
      const done = scannedIds();
      const todo = state.uploads.filter((u) => !u.dateFrom && !done.has(u.id));
      if (!todo.length) return;
      scanning = true;
      busy = true;
      const note = root.querySelector("[data-error]");
      const groups = [];
      const urls = [];
      let reader = null;
      try {
        reader = await openReader(null, { workers: Math.min(2, todo.length) });
        let n = 0;
        for (const u of todo) {
          n++;
          if (note) { note.hidden = false; note.textContent = `Reading dates from earlier pictures… ${n} of ${todo.length}`; }
          try {
            const blob = await (await fetch(await getFullImageUrl(u))).blob();
            const file = new File([blob], u.fileName || "logbook.jpg", { type: blob.type || "image/jpeg" });
            const rows = parseLogbookText(await reader.read(file), { defaultYear: new Date().getFullYear() });
            const span = dateSpan(rows);
            markScanned(u.id);
            if (rows.length) {
              if (span) await dbApi.saveUploadDoc(u.id, { dateFrom: span.from, dateTo: span.to });
              const imageUrl = URL.createObjectURL(blob);
              urls.push(imageUrl);
              groups.push({ label: u.fileName || "Logbook picture", imageUrl, rows });
            }
          } catch { /* skip this picture, keep going */ }
        }
      } catch { /* reader could not start (offline?) - will try again next visit */ }
      if (reader) await reader.close().catch(() => {});
      if (note) { note.hidden = true; note.textContent = ""; }
      busy = false;
      scanning = false;
      if (groups.length) openReviewModal({ groups, onClose: () => urls.forEach((x) => URL.revokeObjectURL(x)) });
    };
    setTimeout(() => autoScanOld && autoScanOld(), 1200);

    // gallery actions
    delegate(root, "click", "[data-view]", (e, btn) => openLightbox(sortedUploads(), Number(btn.dataset.view)));

    delegate(root, "click", "[data-edit]", (e, btn) => {
      const u = state.uploads.find((x) => x.id === btn.dataset.edit);
      if (!u) return;
      const m = openModal({
        title: "Edit picture details",
        body: `
          <form class="form" novalidate>
            <div class="field-row">
              <div class="field"><label>Covers from</label><input type="date" name="dateFrom" value="${esc(u.dateFrom)}" max="${todayStr()}" required /></div>
              <div class="field"><label>Covers until</label><input type="date" name="dateTo" value="${esc(u.dateTo || "")}" max="${todayStr()}" /></div>
            </div>
            <div class="field"><label>Remarks</label><input type="text" name="remarks" maxlength="200" value="${esc(u.remarks || "")}" /></div>
            <p class="form-error" data-err role="alert" hidden></p>
            <div class="form-actions">
              <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
              <button type="submit" class="btn btn-primary">Save details</button>
            </div>
          </form>`,
      });
      const f = m.body.querySelector("form");
      const err = m.body.querySelector("[data-err]");
      m.body.querySelector("[data-cancel]").addEventListener("click", m.close);
      f.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const a = f.dateFrom.value;
        const b = f.dateTo.value || a;
        if (!isValidYMD(a)) {
          err.textContent = "Enter a valid start date.";
          err.hidden = false;
          return;
        }
        if (b < a) {
          err.textContent = "“Covers until” must not be before “Covers from”.";
          err.hidden = false;
          return;
        }
        try {
          await dbApi.saveUploadDoc(u.id, { dateFrom: a, dateTo: b, remarks: f.remarks.value.trim() });
          toast("Picture details updated.", "success");
          m.close();
        } catch (e2) {
          err.textContent = friendlyError(e2);
          err.hidden = false;
        }
      });
    });

    delegate(root, "click", "[data-replace]", (e, btn) => {
      replaceTarget = state.uploads.find((x) => x.id === btn.dataset.replace) || null;
      if (replaceTarget) inputReplace.click();
    });
    inputReplace.addEventListener("change", async () => {
      const file = inputReplace.files[0];
      inputReplace.value = "";
      if (!file || !replaceTarget) return;
      try {
        toast("Replacing picture…", "info");
        await replaceLogbookImage(state.user.uid, replaceTarget, file);
        toast("Picture replaced.", "success");
      } catch (err) {
        toast(friendlyError(err), "error");
      }
      replaceTarget = null;
    });

    delegate(root, "click", "[data-delete]", async (e, btn) => {
      const u = state.uploads.find((x) => x.id === btn.dataset.delete);
      if (!u) return;
      const ok = await confirmDialog({
        title: "Delete this picture?",
        message: "The picture will be permanently removed. Attendance records you already encoded are not affected.",
        confirmText: "Delete picture",
        danger: true,
      });
      if (!ok) return;
      try {
        await deleteLogbookImage(u);
        toast("Picture deleted.", "success");
      } catch (err) {
        toast(friendlyError(err), "error");
      }
    });
  },
};
