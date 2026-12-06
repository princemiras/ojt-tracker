/* =====================================================================
   js/storageService.js  —  logbook / DTR picture handling
   ---------------------------------------------------------------------
   * Validates files (JPG, JPEG, PNG, WEBP).
   * Shrinks big phone photos in the browser before uploading.
   * Saves to Firebase Storage  OR  to Firestore (see USE_FIREBASE_STORAGE
     in firebase-config.js).
   * Uploading a picture NEVER adds hours. Pictures are evidence only.
   ===================================================================== */
import { USE_FIREBASE_STORAGE } from "./firebase-config.js";
import { storage, ref, uploadBytes, getDownloadURL, deleteObject } from "./firebase.js";
import * as dbApi from "./db.js";
import { genId } from "./utils.js";

export const ACCEPT = "image/jpeg,image/png,image/webp";
const ALLOWED_EXT = ["jpg", "jpeg", "png", "webp"];
const MAX_INPUT_BYTES = 25 * 1024 * 1024; // refuse absurdly large originals
const FIRESTORE_MAX_BYTES = 700 * 1024; // keeps each Firestore document safely under 1 MB

/** Returns an error message, or "" when the file is fine. */
export function validateFile(file) {
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const typeOk = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
  if (!typeOk && !ALLOWED_EXT.includes(ext)) return `"${file.name}" is not a JPG, JPEG, PNG or WEBP image.`;
  if (file.size > MAX_INPUT_BYTES) return `"${file.name}" is larger than 25 MB.`;
  return "";
}

/* ------------------------------ image resizing ------------------------------ */

async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Could not read "${file.name}" as an image.`));
      img.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

/** Draws the image smaller (never bigger) and returns a JPEG blob. */
async function resizeToBlob(img, maxDim, quality) {
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff"; // PNG transparency becomes white instead of black
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvasToBlob(canvas, "image/jpeg", quality);
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsDataURL(blob);
  });
}

/** Tiny preview image (saved inside the Firestore document for fast galleries). */
async function makeThumb(img) {
  const blob = await resizeToBlob(img, 260, 0.6);
  return blob ? blobToDataUrl(blob) : "";
}

/** Returns { blob, thumb } ready to save. */
async function prepareImage(file) {
  const img = await loadImage(file);
  const thumb = await makeThumb(img);

  if (USE_FIREBASE_STORAGE) {
    const blob = await resizeToBlob(img, 2200, 0.85);
    if (blob) return { blob, thumb };
    if (file.size <= 10 * 1024 * 1024) return { blob: file, thumb };
    throw new Error(`"${file.name}" could not be processed.`);
  }

  for (const dim of [1400, 1200, 1000, 800, 640]) {
    for (const q of [0.72, 0.6, 0.5]) {
      const blob = await resizeToBlob(img, dim, q);
      if (blob && blob.size <= FIRESTORE_MAX_BYTES) return { blob, thumb };
    }
  }
  throw new Error(`"${file.name}" is too detailed to store without Firebase Storage. Try a smaller picture.`);
}

/* ------------------------------ save / replace / delete ------------------------------ */

/** Stores the picture bytes and returns the fields that describe where it lives. */
async function storeBytes(uid, id, blob, fileName) {
  if (USE_FIREBASE_STORAGE) {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
    const path = `logbook/${uid}/${id}_${safeName}.jpg`;
    const fileRef = ref(storage, path);
    await uploadBytes(fileRef, blob, { contentType: blob.type || "image/jpeg" });
    const url = await getDownloadURL(fileRef);
    return { storageMode: "storage", storagePath: path, url, imageId: "" };
  }
  const dataUrl = await blobToDataUrl(blob);
  await dbApi.saveImageDoc(id, uid, dataUrl);
  return { storageMode: "firestore", storagePath: "", url: "", imageId: id };
}

async function removeBytes(upload) {
  try {
    if (upload.storageMode === "firestore") await dbApi.deleteImageDoc(upload.imageId || upload.id);
    else if (upload.storagePath) await deleteObject(ref(storage, upload.storagePath));
  } catch (err) {
    // Already deleted or never existed: safe to ignore.
    console.warn("Could not delete picture data:", err.code || err.message);
  }
}

/** Uploads one picture and creates its logbookUploads document. */
export async function uploadLogbookImage(uid, file, meta) {
  const problem = validateFile(file);
  if (problem) throw new Error(problem);
  const id = genId();
  const { blob, thumb } = await prepareImage(file);
  const where = await storeBytes(uid, id, blob, file.name);
  await dbApi.saveUploadDoc(id, {
    uid,
    fileName: file.name,
    size: blob.size,
    dateFrom: meta.dateFrom || "",
    dateTo: meta.dateTo || meta.dateFrom || "",
    remarks: meta.remarks || "",
    thumb,
    ...where,
    createdAt: new Date(),
  });
  return id;
}

/** Replaces the picture of an existing upload (keeps date coverage and remarks). */
export async function replaceLogbookImage(uid, upload, file) {
  const problem = validateFile(file);
  if (problem) throw new Error(problem);
  const newId = genId();
  const { blob, thumb } = await prepareImage(file);
  const where = await storeBytes(uid, newId, blob, file.name);
  await dbApi.saveUploadDoc(upload.id, { fileName: file.name, size: blob.size, thumb, ...where });
  await removeBytes(upload);
}

export async function deleteLogbookImage(upload) {
  await removeBytes(upload);
  await dbApi.deleteUploadDoc(upload.id);
}

/** Returns a URL the <img> tag can display (full size). */
export async function getFullImageUrl(upload) {
  if (upload.storageMode === "firestore") {
    const img = await dbApi.getImageDoc(upload.imageId || upload.id);
    return img ? img.dataUrl : upload.thumb || "";
  }
  return upload.url || upload.thumb || "";
}
