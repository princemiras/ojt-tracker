# OJT Tracker — Student Internship Hours Monitoring System

HTML5 + CSS3 + Vanilla JavaScript, with Firebase Authentication, Cloud Firestore and (optionally) Firebase Storage.
No React, Angular or Vue. No build step. Edit in Visual Studio Code and run with Live Server.

---

## 1. Project folder structure

```
ojt-tracker/
├── index.html              Login / Register / Forgot password page
├── app.html                The app shell (sidebar, bottom nav, page area)
├── firestore.rules         Security rules for the database  (paste into Firebase)
├── storage.rules           Security rules for pictures      (paste into Firebase, only if using Storage)
├── package.json            Only used to run the calculation tests
├── README.md               This file
├── css/
│   └── styles.css          All styling: light/dark mode, mobile-first layout, print/PDF
├── js/
│   ├── firebase-config.js  ★ YOU EDIT THIS: paste your Firebase settings here
│   ├── firebase.js         Starts Firebase, exports the functions used by the app
│   ├── auth.js             Login, registration, forgot password (used by index.html)
│   ├── app.js              Login guard, sidebar/bottom nav, page router (used by app.html)
│   ├── calc.js             ★ THE CALCULATION ENGINE (late minutes, lunch, hours, remaining days)
│   ├── store.js            Holds all data and recalculates totals whenever data changes
│   ├── db.js               Every Firestore read/write
│   ├── storageService.js   Picture validation, shrinking, upload, replace, delete
│   ├── ocr.js              Reads text from a logbook / DTR picture (Tesseract.js, in the browser)
│   ├── logbookParser.js    Turns the text into dates + time in / time out
│   ├── reviewModal.js      "Review detected attendance" pop-up (check, correct, then save)
│   ├── recordForm.js       The attendance form (used by Add, Previous Records and Edit)
│   ├── recordViews.js      Table rows, mobile cards, details pop-up, delete flow
│   ├── ui.js               Toasts, pop-ups, confirm dialogs, lightbox, charts
│   ├── utils.js            Date/time formatting and small helpers
│   ├── icons.js            Inline SVG icons
│   └── pages/
│       ├── dashboard.js      Dashboard
│       ├── attendance.js     My Attendance (Time In / Time Out buttons, this week)
│       ├── addAttendance.js  Add Attendance
│       ├── previous.js       Previous OJT Records
│       ├── uploads.js        Logbook / DTR Uploads
│       ├── history.js        Attendance History (search, filters, edit, delete)
│       ├── reports.js        Reports (print / PDF / CSV)
│       ├── settings.js       OJT Settings
│       └── profile.js        My Profile (+ dark mode, change password)
└── tests/
    ├── calc.test.mjs           21 automatic tests of the calculation engine
    └── logbookParser.test.mjs  13 automatic tests of the date/time reader
```

Logout is the last item in the menu (it asks for confirmation, then signs you out).

---

## 2. Open the project in Visual Studio Code

1. Unzip `ojt-tracker.zip` to a folder, for example `C:\Projects\ojt-tracker`.
2. Open **Visual Studio Code**.
3. Click **File → Open Folder…**, choose the `ojt-tracker` folder, click **Select Folder**.
4. Click the **Extensions** icon on the left (four squares), search **Live Server** (by Ritwick Dey), click **Install**.

> The app uses JavaScript modules, which browsers block when you double-click an `.html` file (`file://`).
> It must be opened through a local server. Live Server does that for you.

---

## 3. Create the Firebase project and connect it

1. Go to <https://console.firebase.google.com> and sign in with your Google account.
2. Click **Create a project** (or **Add project**). Name it `ojt-tracker`. Google Analytics is not needed; turn it off. Click **Create project**, then **Continue**.
3. On the project home page, click the **Web** icon `</>` ("Add app").
   - App nickname: `ojt-tracker-web`. Leave "Firebase Hosting" unchecked. Click **Register app**.
   - You will see a block of code with `const firebaseConfig = { ... }`. Keep this page open.
4. In VS Code, open **`js/firebase-config.js`**.
5. Replace every `PASTE_...` value with the matching value from the Firebase page (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`). Save the file with **Ctrl+S**.

### Turn on Authentication
1. In the Firebase console left menu click **Build → Authentication → Get started**.
2. Under **Sign-in method** click **Email/Password**, switch **Enable** on, click **Save**.

### Create the database (Firestore)
1. Click **Build → Firestore Database → Create database**.
2. Location: choose `asia-southeast1 (Singapore)` (closest to the Philippines). Click **Next**.
3. Choose **Start in production mode**, click **Create**.

### Publish the Firestore security rules
1. Open the **Rules** tab in Firestore Database.
2. In VS Code open **`firestore.rules`**, press **Ctrl+A**, **Ctrl+C**.
3. In the Firebase rules editor press **Ctrl+A**, **Ctrl+V**, then click **Publish**.

What these rules do: a student can read, create, change or delete **only** documents whose `uid` is their own. Attendance and previous-record document IDs must be `{uid}_{date}`, so a student cannot create two records for one date, even by hacking the page. Everything not listed is blocked. Passwords are never stored in Firestore (Firebase Authentication keeps them securely).

---

## 4. Where should logbook pictures be stored? (choose ONE)

### Option A — Firebase Storage (the standard way)
Firebase now requires the pay-as-you-go **Blaze** plan to use Cloud Storage, even for new free projects. You must add a payment card, but small student usage normally stays inside the free allowance. You can also set a budget alert in Google Cloud.

1. Firebase console → **Build → Storage → Get started** (upgrade to Blaze when asked).
2. Pick the same location, choose **production mode**, click **Done**.
3. Open the **Rules** tab, copy everything from **`storage.rules`**, paste it, click **Publish**.
4. Keep `export const USE_FIREBASE_STORAGE = true;` in `js/firebase-config.js`.

### Option B — No billing needed (Firestore fallback)
1. In `js/firebase-config.js` change the line to `export const USE_FIREBASE_STORAGE = false;`
2. Nothing else. Pictures are shrunk in the browser (about 1400 px, under 700 KB) and stored in Firestore. They remain clear enough to read handwriting. You do not need `storage.rules`.

Either way: the app first shrinks big phone photos, accepts JPG, JPEG, PNG and WEBP, and **never adds hours automatically**.

---

## 4b. Automatic reading of dates and times from logbook / DTR pictures

In **Logbook / DTR Uploads**, leave **"Read dates and times from the picture automatically"** ticked and press **Upload & read dates**. You do not have to type the dates.

1. The picture is read inside your browser (Tesseract.js, free). The first time it downloads the reading tool (a few MB, needs internet); after that your browser keeps it.
2. The website finds the dates and the time in / time out on each line. A line with 4 times (AM in, AM out, PM in, PM out) uses the first and the last.
3. A pop-up, **Review detected attendance**, shows every day it found. **Nothing is saved yet.** Correct anything that is wrong, untick days you do not want, add a missing day, then press **Save selected records**.
4. Saved days become **Previous OJT Records** and are counted in your total. The picture's "covers from / until" dates are filled in for you.
5. Days that already exist are marked "Already recorded" and cannot be saved twice.
6. Uploaded earlier without reading? Press **Read dates** on the picture's card.

Good to know:
- It works best on **printed** dates and clear, straight, well-lit photos. **Handwriting is often read wrongly**, so always compare each row with the picture (tap the small picture in the pop-up to enlarge it).
- If a time has no AM/PM, the website guesses (time in = morning, time out = afternoon) and shows a yellow "AM/PM guessed" tag.
- If the year is not written, it uses the year of the upload date and shows "year guessed".
- **Manual entry stays manual:** Add Attendance and Previous OJT Records still ask you for the date yourself.

---

## 5. Run and test the app

1. In VS Code, right-click **`index.html`** → **Open with Live Server**. The browser opens at `http://127.0.0.1:5500/index.html`.
2. Click **Register**, fill in the form (password at least 8 characters), click **Create account**. You land on the dashboard.
3. Test on your phone: connect it to the same Wi-Fi as your computer, find your computer's IP (Windows: `ipconfig`, look for IPv4, e.g. `192.168.1.5`) and open `http://192.168.1.5:5500/index.html`. "Take photo" opens the camera, "Choose from gallery" opens your photos.
4. Run the automatic tests (needs Node.js, optional): open **Terminal → New Terminal** in VS Code and run `npm test`. All 34 tests should pass.

### Sample data to prove the calculations (Add Attendance page, default settings)

| Date       | Time In  | Time Out | Expected status | Rendered | Late     |
|------------|----------|----------|-----------------|----------|----------|
| 2026-12-01 | 8:05 AM  | 5:00 PM  | Late            | 7 h 55 m | 1 h 5 m  |
| 2026-12-02 | 7:00 AM  | 5:00 PM  | Present         | 9 h      | none     |
| 2026-12-03 | 7:00 AM  | 12:00 PM | Half Day        | 5 h      | none     |
| 2026-12-04 | 7:30 AM  | 5:00 PM  | Present         | 8 h 30 m | none     |
| 2026-12-05 | (choose status **Absent**) | | Absent       | 0        | none     |

After saving all five, the dashboard must show: **Rendered 30.42 h**, **Remaining 455.58 h**, **Completion 6.26%**, **Completed days 4**, **Late 1.08 h**, **Absences 1**, **Estimated remaining duty days 51** (50 full days + 5 h 35 m).

Also try: a duplicate date (blocked), a Time Out earlier than Time In (rejected), a record with no Time Out (saved as **Incomplete**, not counted until you edit it), uploading pictures (hours do not change), then deleting a record (totals update at once).

---

## 6. How the calculations work

| Item | Rule |
|------|------|
| Rendered time | Actual time between Time In and Time Out, **minus the part of that window that overlaps lunch** (default 12:00–1:00 PM, unpaid). |
| Credit window | By default credit starts no earlier than the official Time In and stops at the official Time Out. Two switches in **OJT Settings** let you credit early arrival or overtime. |
| Late | If Time In is **after the grace limit** (default 8:04 AM), late minutes = Time In − Official Time In. 8:05 AM → 65 minutes late. 8:04 AM → not late. |
| No double counting | Lateness is **not subtracted again**. Arriving at 8:05 simply means the hours between 7:00 and 8:05 were never worked: 8:05–5:00 PM = 8 h 55 m − 1 h lunch = **7 h 55 m**. |
| Status (Auto) | Rendered ≤ half-day limit (default 5 h) → Half Day; else late → Late; else Present. You can override it, or choose Absent. |
| Counted | Present, Late and Half Day with valid times. **Incomplete and Absent are never counted.** |
| Remaining hours | `max(0, required − rendered)`, never negative. |
| Remaining duty days | `ceil(remaining ÷ credited hours of a full day)`. Default full day = 9 h. 276 h ÷ 9 = 30.67 → **31 days**. |
| Completion date | Walks forward day by day, skipping non-working days and holidays, until the remaining duty days are used up. |

All totals come from one function (`summarize` in `js/calc.js`), recomputed live from the raw records and your settings. That is why the dashboard, history and reports always match, and why changing a setting updates everything.

---

## 7. Database structure (Cloud Firestore)

| Collection | Document ID | Contents |
|---|---|---|
| `users` | `{uid}` | uid, email, role, createdAt |
| `studentProfiles` | `{uid}` | fullName, studentId, school, course, company |
| `ojtSettings` | `{uid}` | requiredHours, startDate, schedule, grace, lunch, workingDays, holidays[], supervisorName, credit switches |
| `attendance` | `{uid}_{date}` | uid, date, timeIn, timeOut, statusMode, remarks, calculated snapshot |
| `previousRecords` | `{uid}_{date}` | same fields, for days worked before using the app |
| `logbookUploads` | auto id | uid, dateFrom, dateTo, remarks, thumbnail, storage location |
| `logbookImages` | same as upload id | only when `USE_FIREBASE_STORAGE = false` |

A picture is linked to attendance by **date coverage**: every record automatically shows the pictures whose "covers from/until" dates include its date.

---

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| White page / "Failed to load module" | You opened the file by double-clicking. Use **Open with Live Server**. |
| "Firebase is not connected yet" | `js/firebase-config.js` still has `PASTE_...` values. |
| "Permission denied" / "Could not load your data" | Publish `firestore.rules` (Step 3) in the **Rules** tab of Firestore. |
| Picture upload error 402/403 | Storage needs the Blaze plan. Upgrade, or set `USE_FIREBASE_STORAGE = false`. |
| `auth/operation-not-allowed` | Enable **Email/Password** in Authentication → Sign-in method. |
| Changes do not show | Hard refresh with **Ctrl+Shift+R**. |
| PDF report | Reports → **Print / Save as PDF**, then choose **Save as PDF** as the printer. CSV opens in Excel. |

---

## 9. Optional: put it online with Firebase Hosting
Install Node.js, then in the VS Code terminal: `npm install -g firebase-tools`, `firebase login`, `firebase init hosting` (public directory: `.`, single-page app: **No**), then `firebase deploy`. Your site gets a `https://<project>.web.app` address that works on every phone.
