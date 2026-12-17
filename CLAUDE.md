# CLAUDE.md — English Master

English learning app: GPT-6 Luna sentence analysis + ElevenLabs TTS and listening practice + SM-2 spaced repetition review.

**Current version: v1.7.2-alpha** | [Changelog](docs/specs/CHANGELOG.md) | [Backlog](docs/specs/BACKLOG.md)

## Tech Stack

Next.js 15 (App Router) · React 19 · TypeScript 5 (strict) · SQLite / PostgreSQL · OpenAI GPT-6 Luna · Vitest · ESLint 9

## Structure

```
app/api/         — analyze, sentences, review, audio, auth, progress, tags endpoints
app/speaking/    — timed interview drills with components/speaking/
app/api/speaking/ — themes, question audio, private drill history and attempts
lib/speaking/    — static questions, types and local preview helpers
lib/speaking-store.ts — independent SQLite/Postgres drills, attempts and shared question audio cache
lib/speaking-feedback.ts — structured OpenAI feedback
app/listening/   — repeat and transcript analysis with components/listening/
app/api/listening/ — private sessions, clip playback, corrections and attempts
lib/listening-store.ts — independent SQLite/Postgres listening tables, with elevenlabs-stt.ts, segment.ts and word-diff.ts
app/learn/       — learning page
app/review/      — review page
app/progress/    — learning-progress chart page
components/      — all "use client" (LearnWorkspace, SentenceLibrary, DetailView, AudioPlayer, AuthModal, UserNav, ProgressChart, etc.)
lib/             — db.ts, sentence-store.ts, review.ts, progress.ts, openai.ts, auth.ts, request-user.ts, types.ts
middleware.ts    — route protection (JWT cookie check)
__tests__/       — api/, lib/, properties/ (fast-check)
data/            — sentences.db (audio stored as BLOB/BYTEA in `sentences.audio_data`)
docs/specs/      — CHANGELOG.md, BACKLOG.md, version specs
```

## Key Concepts

- **SM-2 Review:** 8 stages (8h → 1d → 3d → 7d → 14d → 30d → 60d → 120d). Full +1, partial −1, missed → reset.  Logic in `lib/review.ts`.
- **DB:** `sentences` + `sentence_review_states` tables. Provider: `DATASTORE_PROVIDER` → `DATABASE_URL` (pg) → SQLite. Auto-migrations in `lib/db.ts`.
- **Components:** All client-side, hooks-only state, CSS custom properties (design tokens in `globals.css`), `fetch()` to internal API.
- **Design System:** "Calm Education" style — blue primary (`#2563EB`), Inter font, 8px spacing scale. All colors/sizes use CSS variables (`var(--color-*)`, `var(--text-*)`, `var(--space-*)`). See `docs/specs/v0.4.md` for full token reference.
- **Theming:** Light/dark mode via `data-theme` attribute on `<html>`. Dark tokens defined in `[data-theme="dark"]` in `globals.css`. `ThemeToggle` component in nav. Preference stored in `localStorage("theme")`, defaults to system `prefers-color-scheme`.
- **Auth:** Username/password, bcrypt, JWT httpOnly cookie (7d). `lib/auth.ts` for crypto, `middleware.ts` for route protection. 100-user cap. `UserNav` component shows username + logout.

## Commands

```bash
npm run dev      # Dev server :3000
npm run build    # Production build
npm run lint     # ESLint
npm run test     # Vitest
```

## Env Vars

`OPENAI_API_KEY` (required) · `ELEVENLABS_API_KEY` (required for TTS and listening) · `ELEVENLABS_STT_MODEL` (default `scribe_v2`) · `SPEAKING_MODEL` (default `gpt-4.1-mini`) · `SEGMENTATION_MODEL` (defaults to analysis model) · `ANALYSIS_MODEL` (default `gpt-6-luna`) · `OPENAI_BASE_URL` (optional) · `JWT_SECRET` (recommended for prod) · `DATABASE_URL` (pg, optional) · `DATASTORE_PROVIDER` (optional)

For local Listening development without an ElevenLabs key, set `LOCAL_STT_PYTHON` in `.env.local` to a Python executable with faster-whisper, CUDA and a cached large-v3 model. Set `LOCAL_STT_LIBRARIES` if CUDA needs a custom library path. The development fallback pipes audio to `scripts/local-stt.py` in memory. Production always uses ElevenLabs.

Speaking uses the same local transcription setup and FFmpeg with Flite for development question audio when ElevenLabs is unavailable and no key is set. Set `LOCAL_SPEAKING_PREVIEW=1` in development to save transcript-only attempts when `OPENAI_API_KEY` is absent. Production requires both API keys. Only generated question audio is cached. Microphone recordings are never written to the database.

## Iteration Workflow

1. **Propose** — User describes new needs
2. **Discuss** — Clarify scope, break into tasks, agree on version number (v0.2, v0.3…)
3. **Spec** — Write `docs/specs/vX.Y.md` with requirements + implementation plan
4. **Branch** — Create `feature/vX.Y-short-name`, implement
5. **Update** — Append to `docs/specs/CHANGELOG.md`
6. **Review & Merge** — PR → main

Unplanned ideas go to `docs/specs/BACKLOG.md`.
