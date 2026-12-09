# Stand-up Mongolian

Learn Mongolian by watching stand-up comedy on YouTube with an interactive Cyrillic transcript.

- Paste a YouTube link and a Mongolian `.srt` / `.vtt` file (or YouTube's transcript text).
- The video plays in the page while the current line is highlighted and followed.
- Tap any word for its meaning and an approximate suffix breakdown (built in, no account needed).
- Tap **English** on a line for a translation (free, via [MyMemory](https://mymemory.translated.net)).
- Optional: add your own Claude API key in Settings for exact grammar breakdowns and notes on slang and jokes.
- Save words and review them as flashcards. Everything is stored in your browser.

Subtitles are never bundled with the app — each person brings their own.

Plain static site: `index.html`, `app.js`, `mongolian.js`. No build step. Works as a Home Screen app on iPhone, and plays your own video files too.

Tests: `python tests/run_all.py` (Playwright). Project notes for contributors and Claude Code: [CLAUDE.md](CLAUDE.md).
