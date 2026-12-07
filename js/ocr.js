/* =====================================================================
   js/ocr.js  —  reads text from a logbook / DTR picture, in the browser
   ---------------------------------------------------------------------
   Uses Tesseract.js (free, open source). It is downloaded only when the
   student first reads a picture, then cached by the browser. The picture
   never leaves the phone for this step.
   Tesseract reads PRINTED text well. Handwriting is often wrong, which is
   why the student always reviews the result (reviewModal.js).
   ===================================================================== */

const TESSERACT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
let scriptPromise = null;

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = TESSERACT_URL;
      s.onload = resolve;
      s.onerror = () => {
        scriptPromise = null;
        reject(new Error("Could not load the picture-reading tool. Check your internet connection and try again."));
      };
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

async function loadBitmap(file) {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not open the picture."));
      img.src = url;
    });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

/** Resize, convert to grey and stretch the contrast so the text stands out. */
async function preprocess(file) {
  const img = await loadBitmap(file);
  const longest = Math.max(img.naturalWidth, img.naturalHeight);
  let scale = 1;
  if (longest > 2000) scale = 2000 / longest; // big phone photos: shrink (faster)
  else if (longest < 1400) scale = Math.min(2, 1800 / longest); // small screenshots: enlarge
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) {
    const g = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
    px[i] = px[i + 1] = px[i + 2] = g;
    hist[g | 0]++;
  }
  // stretch between the 2nd and 98th percentile of brightness
  const total = w * h;
  let acc = 0;
  let lo = 0;
  let hi = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= total * 0.02) {
      lo = v;
      break;
    }
  }
  acc = 0;
  for (let v = 255; v >= 0; v--) {
    acc += hist[v];
    if (acc >= total * 0.02) {
      hi = v;
      break;
    }
  }
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < px.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((px[i] - lo) * 255) / range));
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/** Starts downloading the reading tool early (e.g. as soon as pictures are chosen). */
export function preloadReader() {
  return loadTesseract().catch(() => {});
}

/**
 * Opens a reader that can read several pictures AT THE SAME TIME
 * (a small pool of workers, one download of the tool).
 * onProgress(0..1) is called while pictures are being read.
 * Usage:  const reader = await openReader(cb);  const text = await reader.read(file);  await reader.close();
 */
export async function openReader(onProgress, { workers = 1 } = {}) {
  await loadTesseract();
  const count = Math.max(1, Math.min(4, workers));
  const pool = await Promise.all(
    Array.from({ length: count }, async () => {
      const w = await window.Tesseract.createWorker("eng", 1, {
        logger: (m) => {
          if (m.status === "recognizing text" && onProgress) onProgress(m.progress);
        },
      });
      await w.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1" });
      return w;
    })
  );
  const free = [...pool];
  const waiting = [];
  const acquire = () => (free.length ? Promise.resolve(free.pop()) : new Promise((r) => waiting.push(r)));
  const release = (w) => (waiting.length ? waiting.shift()(w) : free.push(w));
  return {
    size: count,
    async read(file) {
      const canvas = await preprocess(file); // preparing can overlap with other pictures being read
      const w = await acquire();
      try {
        const { data } = await w.recognize(canvas);
        return data.text || "";
      } finally {
        release(w);
      }
    },
    close() {
      return Promise.all(pool.map((w) => w.terminate()));
    },
  };
}
