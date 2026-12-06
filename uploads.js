/* =====================================================================
   js/pages/uploads.js  —  Logbook / DTR Uploads
   Pictures are SUPPORTING EVIDENCE ONLY. Uploading never adds hours.
   ===================================================================== */
import { state } from "../store.js";
import { isValidYMD } from "../calc.js";
import { esc, fmtDate, fmtBytes, todayStr, delegate, friendlyError, pluralize } from "../utils.js";
import { icon } from "../icons.js";
import { toast, openModal, confirmDialog, openLightbox, emptyState } from "../ui.js";
import { ACCEPT, validateFile, uploadLogbookImage, replaceLogbookImage, deleteLogbookImage } from "../storageService.js";
import * as dbApi from "../db.js";

let pending = []; // [{ file, url }]
let busy = false;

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
  return u.dateTo && u.dateTo !== u.dateFrom ? `${fmtDate(u.dateFrom)} – ${fmtDate(u.dateTo)}` : fmtDate(u.dateFrom);
}

function encodedCount(u) {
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
        </div>
        <div class="photo-actions">
          <a class="btn btn-ghost btn-sm" href="#/previous?date=${encodeURIComponent(u.dateFrom)}">${icon("book", 16)} Encode</a>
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

    <div class="note note-info">${icon("info", 18)}<span><strong>Pictures never add hours by themselves.</strong> After uploading, encode each day in
      <a href="#/previous">Previous OJT Records</a> so the hours are verified by you.</span></div>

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
        <div class="field-row">
          <div class="field"><label for="up-from">Covers from</label><input type="date" id="up-from" name="dateFrom" max="${todayStr()}" required /></div>
          <div class="field"><label for="up-to">Covers until <span class="muted">(optional)</span></label><input type="date" id="up-to" name="dateTo" max="${todayStr()}" /></div>
        </div>
        <div class="field"><label for="up-remarks">Remarks <span class="muted">(optional)</span></label>
          <input type="text" id="up-remarks" name="remarks" maxlength="200" placeholder="e.g. Logbook page 3, week 1 to 2" /></div>
        <p class="form-error" data-error role="alert" hidden></p>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary btn-lg" data-submit>${icon("upload", 18)} <span>Upload pictures</span></button>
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
  },
  destroy() {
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

    function addFiles(fileList) {
      const problems = [];
      for (const file of fileList) {
        const problem = validateFile(file);
        if (problem) problems.push(problem);
        else pending.push({ file, url: URL.createObjectURL(file) });
      }
      pendingEl.innerHTML = pendingHtml();
      showError(problems.join(" "));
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

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      showError("");
      const dateFrom = form.dateFrom.value;
      const dateTo = form.dateTo.value;
      if (!pending.length) return showError("Choose at least one picture first.");
      if (!isValidYMD(dateFrom)) return showError("Enter the first date these pictures cover.");
      if (dateTo && (!isValidYMD(dateTo) || dateTo < dateFrom)) return showError("“Covers until” must not be before “Covers from”.");

      busy = true;
      submit.disabled = true;
      submit.classList.add("loading");
      const label = submit.querySelector("span");
      const total = pending.length;
      let done = 0;
      const failed = [];
      for (const item of [...pending]) {
        label.textContent = `Uploading ${done + 1} of ${total}…`;
        try {
          await uploadLogbookImage(state.user.uid, item.file, { dateFrom, dateTo, remarks: form.remarks.value.trim() });
          done++;
          URL.revokeObjectURL(item.url);
          pending = pending.filter((p) => p !== item);
          pendingEl.innerHTML = pendingHtml();
        } catch (err) {
          failed.push(friendlyError(err));
        }
      }
      busy = false;
      submit.disabled = false;
      submit.classList.remove("loading");
      label.textContent = "Upload pictures";
      if (done) toast(`${pluralize(done, "picture", "pictures")} uploaded. Remember to encode the hours.`, "success");
      if (failed.length) showError(failed[0]);
      else form.reset();
    });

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
