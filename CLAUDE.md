# Stand-up Mongolian

Learn Mongolian (Cyrillic) by watching stand-up comedy — starting with UB Comedy Club on YouTube — with the video playing beside an interactive transcript built from Mongolian subtitles.

- Live site: https://lightbulbly.github.io/standup-mongolian/ (GitHub Pages, `main` branch, root folder)
- Repo: https://github.com/Lightbulbly/standup-mongolian
- Earlier prototype (a Claude page, no embedded video, has a caption-grabber bookmarklet): https://claude.ai/artifact/9Awuu5bUx2Mh5KfsV3x6Hm

## How the code is laid out

Plain static site. No framework, no build step, no package.json.

| File | What it holds |
|---|---|
| `index.html` | All markup and CSS. Desktop styles first; the phone layout is the `@media (max-width:860px)` block near the end of the file, placed last so it wins over earlier rules. |
| `app.js` | All app logic, in one IIFE: state and storage, subtitle parsing, translation, players, line sync, cursor, word cards, flashcards, keyboard and touch controls, add/settings/backup. |
| `mongolian.js` | `window.MN`: Cyrillic→Latin transliteration, a small lexicon, and an approximate rule-based suffix splitter (`analyze(word)`). |
| `manifest.json`, `icons/` | Home Screen web app (PWA) manifest and icons. |
| `tests/` | Playwright browser tests (see below). |

**Every change to `app.js` or `mongolian.js` must bump the `?v=N` query on their `<script>` tags in `index.html`** (currently `v=31`) — GitHub Pages caches scripts and phones otherwise keep the old version.

Branches: `main` is live. `mobile-ios` was used to build the iPhone layout and is currently identical to `main`.

## Data (all in the visitor's own browser — nothing is shared or uploaded)

- `localStorage`: `sm.lessons` (lessons: `{id, title, yt, local?, lines:[{t, e, mn}]}`), `sm.cache` (translations; keys `l:<line>` and `w:<line>|<word>`), `sm.deck` (saved words + spaced-repetition fields), `sm.set` (MyMemory email, optional Claude key + model), `sm.ui` (toggles, repeat count, speed), `sm.cur`.
- IndexedDB `standup-mongolian` → store `videos`: local video/audio files keyed by lesson id.
- Backup: Settings → download/restore a JSON file with lessons, words, translations and settings (videos and the Claude key are not included; a lesson whose video is missing asks for the file again).
- If storage is full, `save()` drops the older half of the cached translations and retries, then warns once.
- `navigator.storage.persist()` is requested; Safari may still clear data after 7 days without a visit unless the app is on the Home Screen.

## Core behaviour (decided — keep it this way unless asked)

- **A line runs from its timestamp to the next timestamp.** The subtitle file's own end times are ignored (they often overlap or stop early).
- **Sync loop** every 50 ms. If playback crossed into the next line between checks, pause and step back to the boundary. "Pause each line" is **on by default**.
- **Repeat count** 1–9 or ∞ (`ui.rep`, 0 = loop). The phone chip cycles 1, 2, 3, 5, ∞.
- **Clock** (`now()`, `seek()`, `seeking()`): real YouTube reports its time late — it refreshes only every few hundred ms and can return the pre-seek time right after a seek. So the app counts forward from the last reported time between refreshes, stops each line 80 ms early (`EARLY`), and after any seek skips line-end checks until the reported time has caught up (1 s fallback). Without this, repeats get used up in a few ticks. `tests/test_lag.py` runs the fake player with that lag (`window.__lag = true`).
- **Debug readout**: triple-tap the speed chip on a phone (three taps cycle the speed back to where it was), or open the site with `?debug`. Shows reported vs smoothed time and the last seeks/pauses.
- **Players**: YouTube IFrame API (`ytP`) or a local `<video>` (`LOCAL` adapter) behind one interface used through the `player` variable: `getCurrentTime`, `seekTo`, `playVideo`, `pauseVideo`, `getPlayerState`, `setPlaybackRate`.
- **Highlighting**: active line = gold fill, bar and a NOW tag; selected line = blue border and a SELECTED tag; other lines fade. Played/selected lines are always scrolled to the middle of the view (inside the transcript box only — never scroll the page).
- **Cursor**: a text cursor moves through the active line in reading order; its position is estimated by syllable (vowel groups) with short pauses at punctuation; words already reached turn gold. It is an estimate — subtitles only give line timings. **No word-by-word playback** (tried and dropped).
- **Word card**: Latin spelling, dictionary form, meaning, approximate suffix breakdown (e.g. оч + оо + гүй), "show this line in English", Save to My words. (No edit button on the card: editing starts from holding the line.)
- **Editing a line** (`editLine` / `endEdit`): phone — hold a line away from its words (timestamp row, space beside the text) and an "✎ Edit line" button (`#editPop`) appears under the thumb; let go on it to edit. Desktop — E edits the selected line. The line's Mongolian turns into a text box in place and playback pauses. The cursor goes to the word boundary nearest the hold (`caretAt`), else the end; in practice the gap between words is too narrow to hold (the touch snaps to the word), so it's usually the end. The touchend that opens it calls `preventDefault()` so no mouse events follow and steal the focus. Enter or Save keeps it, Esc or Cancel drops it. The first edit keeps the file's text in `l.orig` ("Restore original"). Translations are cached by line text, so an edited line is translated again. Touches inside `.edit` are ignored by the phone gesture handlers. Text only for now (no timing, split or merge).
- **Translation**: MyMemory by default (free, CORS, ~5k chars/day per visitor, 50k with an email). Optional: the visitor's own Claude API key, called from the browser with `anthropic-dangerous-direct-browser-access`, models `claude-haiku-5-5` / `claude-sonnet-5-5`, for exact breakdowns and slang/joke notes.

### Desktop keyboard (number pad)

| Key | Action |
|---|---|
| 5 / 2 | Move the selection up / down (doesn't play) |
| Enter | Play the selected line (it becomes active) |
| 0 | Play / pause |
| 1 | Repeat the active line · double-tap: previous line |
| 3 / 4 | Next / previous line |
| 6 | English for the selected line |
| 7 | Selection back to the active line |
| 8 | Pause-each-line on/off |
| 9 | Replay the active line slowly (0.75× — YouTube only plays at set speeds) |
| Shift + 1…9 / Shift + 0 | Play each line that many times / loop |

Laptop fallbacks: ↑ ↓ select, Enter play, R repeat, E edit the selected line, ← → previous/next, Space play/pause, `?` key guide. Plain top-row digits do nothing.

### iPhone (≤860 px) — Home Screen web app, gestures only

Layout, top to bottom: header (lesson picker, Words, ＋ Add, ⋯ More) → video (tap to play/pause) → status chips (pause each line, repeat, speed) → transcript.

| Gesture | Action |
|---|---|
| Tap a line | Play it |
| Tap the playing line | Pause; tap again resumes (or replays if the line had finished) |
| Double tap a line (< 320 ms) | Play it from the start (the first tap still acts at once) |
| Short swipe up / down (< 140 px, < 400 ms) | Play the next / previous line |
| Drag slowly, let go | Play the line in the middle (where the drag landed) |
| Long or fast swipe | Glide through the transcript; the middle line is highlighted (tap to play) |
| Hold a line away from its words (450 ms), let go | An Edit button shows under the thumb; letting go on it edits the line |
| Hold a line, then slide off the Edit button | Move one line per 40 px up / down; let go to play the line you land on (same line = a tap) |
| Swipe a line left / right | English under that line / Mongolian only |
| Hold a word (450 ms) | Word card (bottom sheet) |

After a swipe or drag picks a new line (`playSlide`): playback pauses and the target gets a blue SELECTED outline (`.tgt`). The gold highlight, a `.spot` overlay that stays gold the whole way (no colour change), hops there one line at a time, each hop a short slide. The hops start quick and slow down near the target, at most 12 hops and about 2 s. The screen follows it. On landing, a blue ripple marks the selection (`.landed`), the blue fades (`.tgt-out`), and then the line plays. A new touch cancels it, and it's skipped with reduced motion. This is the owner's design: keep the gold as the thing that moves and the blue as the destination.

The app owns vertical scrolling in the phone transcript (`touch-action:none` plus its own drag and glide), so it can tell a short flick from a long one. Set `scrollTop` with `scrollTo({behavior:'instant'})` there: the transcript has `scroll-behavior:smooth`.

There is no hold-to-repeat any more (replaced by double tap to restart, at the owner's request; hold now edits). The active line's tag shows its place and what a tap will do, e.g. "3 / 9 · NOW · tap to pause · double tap to restart", "3 / 9 · PAUSED · tap to resume · double tap to restart", "3 / 9 · DONE · tap to replay" (`data-n` on its `.body`). There is no separate line-count chip on phones.

Sheets (word card, More, Words, Add, Settings) slide up and close with a swipe down or a tap on the dimmed area. Landscape puts the video and transcript side by side. There are deliberately **no buttons in the lower half of the screen**. On iPhone the very first YouTube play may need one tap on the video itself.

## Product decisions

- **No bundled or shared subtitles.** The UB Comedy Club subtitles are their copyrighted text, so each user brings their own `.srt` (e.g. from downsub.com). Lessons stay personal to each browser. A shared list of video *links* (no subtitle text) would be fine.
- **Captions can't be auto-fetched** from a static page: YouTube blocks timedtext without its player's token and the page can't call YouTube anyway.
- **iPhone first as a Home Screen web app.** An App Store version would wrap this same site (e.g. Capacitor) — needs a Mac with Xcode and an Apple Developer account. Android after that.
- The owner prefers to see a proposed layout/plan before big UI changes.

## Testing

```bash
pip install playwright && python -m playwright install chromium   # ffmpeg is needed for the local-video test
python tests/run_all.py            # or run tests/test_desktop.py, test_phone.py, test_lag.py, test_local_video.py
```

The tests serve the repo locally and drive Chromium. YouTube can't play in a headless browser, so `tests/helpers.py` swaps in a fake YouTube player that logs every `seek` and `pause` into `window.__log`. Phone tests use Playwright's iPhone 13 emulation (Chromium engine, not real Safari). Screenshots go to `tests/out/` (git-ignored).

Not yet verified: a real iPhone / Safari, real YouTube playback with line sync, whether holding a word triggers iOS text selection.

## Ideas backlog

Known-word tracking (LingQ-style), joke-breakdown cards, shadowing (record yourself and compare), daily one-liners, shared video-link list, App Store wrapper, Android.
