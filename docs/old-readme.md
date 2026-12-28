Old Readme

# Vocab learning (web app)

This web app is for memorising vocabulary, especially in foreign languages.
It is hosted for free on Cloudflare.

## Core functionality (frontend)

# Play

This is the main view, where a word appears and the user must type the correct translation into a text field below.
If the input is an exact match, the app displays "correct!" and shows the next word.
By default, the app works in batches of 20 words, but this batch size can be changed in settings.
If the input is not an exact match, the app displays "try again!" or a more specific warning about capitalisation or noun gender.
The user can make the correct translation appear for 4 seconds, during which the input field is deactivated.
When this happens, the word to translate is inserted into the list 3 positions ahead: 3 words later, the user must translate it again.
When there are no words left in the list, the quiz ends and the score is displayed.
Buttons appear to play again (start a new quiz) or switch language.

## Words

For each language in the app, shows a list of words.
A "word" can be any string of characters, and may be composed of several words.
Each row shows the word, its translation, the number of times it was revised, the number of times it was revised correctly, and the memory score.
Revising a word several times in one quiz due to asking for the hint counts as a single revision here.
Each word has an edit button and a delete button.
Clicking the delete button opens a confirmation dialog.
Clicking the edit button makes the word editable inline, with the cursor becoming active at the end of the word.

## Logs

Show each word revision, with date and time, from most recent (top) to oldest.
Clicking the export to csv / json button downloads a csv / json file respectively.

## Settings

Interface to adjust repeat spacing, quiz size and hint display time.

### Cloudflare Workers Backend

## Deployment

The whole app is deployed as a single Cloudflare Worker (project name `vocab-learning`).
The Vite-built frontend (`frontend/dist`) is served as static assets by the Worker, so the
SPA and the `/api` endpoints share one origin — no CORS and no `VITE_API_URL` needed.

1. Create the KV namespace and put its ID in `backend/wrangler.toml`:
   ```sh
   cd backend && wrangler kv namespace create VOCAB_KV
   ```
   Replace `id = "vocab_kv_placeholder"` with the returned namespace ID.
2. Deploy:
   ```sh
   npm run deploy   # builds the frontend, then deploys the Worker
   ```

For local development, run `npm run dev:backend` and `npm run dev:frontend` in separate
terminals; the frontend dev server proxies `/api` to the Worker on `localhost:8787`.

# To do

## Bugs to fix

## Fixed

- At the end of the quiz, the progress bar went to 19/20, and then to 0/20. The results screen no longer shows a progress label, and the progress correctly reaches the full queue size before completion. A test locks this behaviour.

- Going from Playview to another view and then back to Playview ended the current quiz. The in-progress quiz is now saved to and restored from localStorage on remount, so navigating away and back resumes it. A test locks this behaviour.

- Clicking the "start new quiz" button always displayed the warning "This language has no vocab yet. Add vocab in the Words section." — the button was wired to `startGame`, so React passed the click event as the language argument. It now calls `startGame()` with no arguments, and tests lock this behaviour.

- The results screen never appeared at the end of a quiz: hinted words were re-inserted into the review queue and inflated the progress bar to 20/20, so the quiz looked finished while repeated words kept coming. A hinted word no longer counts toward progress (only the repeated copy does, once answered without a hint), and the results screen now appears once the full queue — including all re-inserted words — is exhausted. Tests lock this behaviour.

- Finishing a quiz instantly restarted a new one: pressing Enter to submit the last answer (or a key-repeat/double-tap of Enter) hit a global shortcut that started a new quiz whenever no word was current, resetting the progress bar to 0. Enter now only submits answers; starting a new quiz requires the "Start New Quiz" button or the `N` shortcut. A test locks this behaviour.

- Leaving the Play view after finishing a quiz and coming back resumed the finished quiz from its last saved state, showing leftover (re-inserted) words instead of the results screen. Completed quizzes are now cleared from storage, so only in-progress quizzes are restored, and a test locks this behaviour.

- Asking for a hint did not re-insert the current word into the quiz list. The word is now inserted `wordSpacing` positions ahead, so it must be translated again after that many words.

## Testing

Frontend (Vitest, jsdom) and backend (Vitest, in-memory KV mock) both run unit/component tests:

```sh
npm test        # frontend + backend test suites
npm run lint    # clean (0 errors)
```

## Features to add

- Make the whole interface available in more languages: French, German, Italian, Spanish. All langauge content should be in a separate file, not hard-coded in the scripts.

