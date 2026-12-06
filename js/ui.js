/* =====================================================================
   js/ui.js  —  reusable interface pieces: toast, modal, confirm, lightbox
   ===================================================================== */
import { icon } from "./icons.js";
import { esc, fmtDate, delegate } from "./utils.js";
import { getFullImageUrl } from "./storageService.js";
import { evidenceFor } from "./store.js";

/* ------------------------------ toast ------------------------------ */
export function toast(message, type = "info") {
  let host = document.getElementById("toasts");
  if (!host) {
    host = document.createElement("div");
    host.id = "toasts";
    host.setAttribute("aria-live", "polite");
    document.body.appendChild(host);
  }
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  const iconName = type === "success" ? "check" : type === "error" ? "alert" : "info";
  el.innerHTML = `${icon(iconName, 18)}<span>${esc(message)}</span>`;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  setTimeout(
    () => {
      el.classList.remove("show");
      setTimeout(() => el.remove(), 250);
    },
    type === "error" ? 6000 : 3200
  );
}

/* ------------------------------ modal ------------------------------ */
/**
 * openModal({ title, body (HTML string), size: "md" | "lg" })
 * returns { el, body, close }
 */
export function openModal({ title, body = "", size = "md", onClose }) {
  const wrap = document.createElement("div");
  wrap.className = "modal-wrap";
  wrap.innerHTML = `
    <div class="modal modal-${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        <button type="button" class="icon-btn" data-close aria-label="Close">${icon("x")}</button>
      </div>
      <div class="modal-body">${body}</div>
    </div>`;
  document.body.appendChild(wrap);
  document.body.classList.add("no-scroll");
  requestAnimationFrame(() => wrap.classList.add("show"));

  let closed = false;
  const onKey = (e) => {
    if (e.key === "Escape") close();
  };
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey);
    wrap.classList.remove("show");
    setTimeout(() => {
      wrap.remove();
      if (!document.querySelector(".modal-wrap")) document.body.classList.remove("no-scroll");
    }, 180);
    if (onClose) onClose();
  }
  document.addEventListener("keydown", onKey);
  wrap.querySelector("[data-close]").addEventListener("click", close);
  wrap.addEventListener("mousedown", (e) => {
    if (e.target === wrap) close();
  });
  return { el: wrap, body: wrap.querySelector(".modal-body"), close };
}

/** Promise-based confirmation dialog. Resolves true / false. */
export function confirmDialog({ title = "Are you sure?", message = "", confirmText = "Confirm", danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    const m = openModal({
      title,
      size: "sm",
      body: `
        <p class="confirm-msg">${esc(message)}</p>
        <div class="form-actions">
          <button type="button" class="btn btn-ghost" data-no>Cancel</button>
          <button type="button" class="btn ${danger ? "btn-danger" : "btn-primary"}" data-yes>${esc(confirmText)}</button>
        </div>`,
      onClose: () => {
        if (!answered) resolve(false);
      },
    });
    m.body.querySelector("[data-no]").addEventListener("click", () => m.close());
    m.body.querySelector("[data-yes]").addEventListener("click", () => {
      answered = true;
      resolve(true);
      m.close();
    });
  });
}

/* ------------------------------ lightbox ------------------------------ */
/** Shows logbook pictures one at a time with previous / next buttons. */
export function openLightbox(uploads, startIndex = 0) {
  if (!uploads.length) return;
  let i = Math.min(Math.max(0, startIndex), uploads.length - 1);
  let token = 0;
  const m = openModal({
    title: "Logbook picture",
    size: "lg",
    body: `
      <div class="lightbox">
        <button type="button" class="icon-btn lb-nav" data-prev aria-label="Previous picture">${icon("left")}</button>
        <figure>
          <div class="lb-frame"><div class="spinner"></div><img alt="Logbook picture" hidden /></div>
          <figcaption></figcaption>
        </figure>
        <button type="button" class="icon-btn lb-nav" data-next aria-label="Next picture">${icon("right")}</button>
      </div>`,
  });
  const img = m.body.querySelector("img");
  const spin = m.body.querySelector(".spinner");
  const cap = m.body.querySelector("figcaption");
  const prev = m.body.querySelector("[data-prev]");
  const next = m.body.querySelector("[data-next]");

  async function show() {
    const u = uploads[i];
    const my = ++token;
    img.hidden = true;
    spin.hidden = false;
    const range =
      u.dateTo && u.dateTo !== u.dateFrom ? `${fmtDate(u.dateFrom)} – ${fmtDate(u.dateTo)}` : fmtDate(u.dateFrom);
    cap.textContent = `${i + 1} of ${uploads.length} · ${range}${u.remarks ? " · " + u.remarks : ""}`;
    prev.disabled = i === 0;
    next.disabled = i === uploads.length - 1;
    try {
      const url = await getFullImageUrl(u);
      if (my !== token) return;
      img.src = url;
      img.hidden = false;
    } catch (e) {
      cap.textContent += " (could not load picture)";
    }
    spin.hidden = true;
  }
  prev.addEventListener("click", () => {
    if (i > 0) {
      i--;
      show();
    }
  });
  next.addEventListener("click", () => {
    if (i < uploads.length - 1) {
      i++;
      show();
    }
  });
  show();
  return m;
}

/* ------------------------------ small builders ------------------------------ */
export function statusBadge(status) {
  const cls = String(status || "").toLowerCase().replace(/\s+/g, "-");
  return `<span class="badge badge-${esc(cls)}">${esc(status || "—")}</span>`;
}

export function emptyState(iconName, title, text, actionHtml = "") {
  return `<div class="empty">${icon(iconName, 36)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${actionHtml}</div>`;
}

export function skeleton() {
  return `<div class="skeleton-block"></div><div class="skeleton-block"></div>`;
}

/**
 * Small picture thumbnails for every logbook upload whose date coverage
 * includes `date`. Clicking opens the lightbox (see bindEvidenceClicks).
 */
export function evidenceThumbs(date, { size = "sm" } = {}) {
  const list = evidenceFor(date);
  if (!list.length) return '<span class="muted">—</span>';
  const shown = list
    .slice(0, 3)
    .map((u) => (u.thumb ? `<img src="${esc(u.thumb)}" alt="" />` : icon("image", 16)))
    .join("");
  const more = list.length > 3 ? `<span class="thumb-more">+${list.length - 3}</span>` : "";
  const label = `View ${list.length} logbook picture${list.length > 1 ? "s" : ""}`;
  return `<button type="button" class="thumbs thumbs-${size}" data-act="evidence" data-date="${esc(date)}" aria-label="${label}">${shown}${more}</button>`;
}

/** Call once on a page root so evidence thumbnails open the lightbox. */
export function bindEvidenceClicks(root) {
  delegate(root, "click", '[data-act="evidence"]', (e, el) => {
    e.preventDefault();
    openLightbox(evidenceFor(el.dataset.date), 0);
  });
}

/**
 * Simple CSS bar chart.
 * rows: [{ label, value (minutes), title }]
 */
export function barChart(rows) {
  if (!rows.length) return '<p class="muted">No hours recorded yet.</p>';
  const max = Math.max(...rows.map((r) => r.value), 1);
  const bars = rows
    .map((r) => {
      const pct = Math.max(r.value > 0 ? 3 : 0, Math.round((r.value / max) * 100));
      const hrs = Number((r.value / 60).toFixed(1));
      return `<div class="bar-col" title="${esc(r.title || r.label)}">
        <span class="bar-val">${hrs}</span>
        <div class="bar-track"><div class="bar-fill" style="height:${pct}%"></div></div>
        <span class="bar-label">${esc(r.label)}</span>
      </div>`;
    })
    .join("");
  return `<div class="bars">${bars}</div>`;
}
