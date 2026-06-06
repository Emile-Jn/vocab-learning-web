# Walkthrough: VocabLearning macOS to React + Cloudflare KV Web App Port

We have successfully created a web app version of the `VocabLearning` macOS app using **React** (Vite-based) for the frontend and **Cloudflare Workers** (Wrangler-based) for the database backend, leveraging **Cloudflare KV** for persistence.

---

## What We Did

We created a new directory [VocabLearningWeb](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb) inside the project and structured it as a monorepo:

### 1. Cloudflare Workers Backend
Located in [backend/](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/backend):
* [wrangler.toml](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/backend/wrangler.toml): Configures compatibility, main entrypoint, and binds the KV namespace (`VOCAB_KV`).
* [src/index.js](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/backend/src/index.js): Exposes CORS-enabled API endpoints for managing languages, words, and logs:
  - `GET /api/data` (Bulk loads active/hidden lists in parallel).
  - `POST /api/languages` & `DELETE /api/languages/:name` & `POST /api/languages/:name/recover` (Hides/recovers languages dynamically).
  - `POST /api/words/:language` & `POST /api/words/:language/batch` (Batch inserts words instantly).
  - `DELETE /api/words/:language/:id` (Deletes words).
  - `POST /api/logs/:language` (Saves audit trails and updates flashcard repetition parameters).

### 2. React Frontend
Located in [frontend/](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/frontend):
* [src/utils/db.js](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/frontend/src/utils/db.js): Handles communication with the Cloudflare Worker. It includes an **automated local-first mock fallback** using browser `localStorage` if the backend API is offline.
* [src/context/AppDataContext.jsx](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/frontend/src/context/AppDataContext.jsx): Ported the exact spaced repetition scheduling and streaks logic from the Swift models (`AppDataController` / `AppData`):
  - **Ease Factor** calculation: computes spacing intervals in seconds based on consecutive correct attempts and time elapsed.
  - **Memory Score** computation: `easeFactor / timeSinceLastRevision`.
  - **Streak** algorithm: checks date boundaries and calculates daily usage streaks.
* [src/App.jsx](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/frontend/src/App.jsx): Integrates the header, sidebar, and tab navigation layout.
* [src/components/PlayView.jsx](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/frontend/src/components/PlayView.jsx): Flashcard practice mode with auto-focus inputs, animated diagnostic feedback, progress meters, audio feedback, and keyboard shortcuts (`Cmd+J`/`Ctrl+J` for hints, `S` for switching languages, `N` for new quizzes).
* [src/components/WordsView.jsx](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/frontend/src/components/WordsView.jsx): Vocabulary grids supporting search queries, adding new pairs, inline editing, and importing JSON or exporting JSON/TSV files via native client-side downloads.
* [src/components/LogsView.jsx](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/frontend/src/components/LogsView.jsx): Audit list of revisions, ordered from most recent to oldest, including logs export (JSON/CSV).
* [src/components/SettingsView.jsx](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/frontend/src/components/SettingsView.jsx): Options forms to adjust chimes, repeat spacing, quiz sizes, and hint display times.
* [src/components/StatsView.jsx](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/frontend/src/components/StatsView.jsx): Displays overall and language-level logs metrics (attempts, correct rates).

### 3. Styling & Assets
* [src/index.css](file:///Users/emilejohnston/Xcode%20projects/VocabLearning/VocabLearningWeb/frontend/src/index.css): Obsidian dark theme utilizing the premium Google Font "Outfit", neon purple/indigo glows, frosted glass cards (glassmorphism), and transitions.
* Sound Assets: Ported `applepay.mp3` and `wrong.mp3` to `frontend/public/sounds/`.
* Seed Datasets: Ported `Deutsch.json` and `slovensky_raw.json` to `frontend/public/data/` and added onboarding buttons to pre-seed the database with them automatically.

---

## How to Run Locally

### 1. Running Frontend in Offline Mock Mode (Zero-Config)
To test the app instantly using the browser's `localStorage` as a mock KV database:
1. Open a terminal in `/Users/emilejohnston/Xcode projects/VocabLearning/VocabLearningWeb/frontend`.
2. Run `npm run dev`.
3. Open the link in the browser. You will see a banner in **Settings** indicating it is running in local offline fallback mode.
4. Click the onboarding buttons on the Play screen to load German or Slovak vocab lists!

### 2. Running Frontend + Backend (Cloudflare Worker Local KV Dev)
To run the full Cloudflare Workers integration locally:
1. Start the backend API dev server:
   - Open a terminal in `/Users/emilejohnston/Xcode projects/VocabLearning/VocabLearningWeb/backend`.
   - Run `npm run dev`. (This starts Wrangler's dev server on `http://localhost:8787` with local KV simulation).
2. Start the frontend dev server:
   - Open a terminal in `/Users/emilejohnston/Xcode projects/VocabLearning/VocabLearningWeb/frontend`.
   - Run `npm run dev`.
3. The frontend will automatically detect the backend on port 8787 and sync data directly to the local Wrangler KV database.
