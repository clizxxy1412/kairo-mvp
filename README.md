# Repeat

Repeat was called Kairo until version 2. The repository, the web address, the store identifiers and the `KAIRO_*` settings keep the old name on purpose, because changing them would break what people already have.

Film a timelapse of your workout, post it to your friends, and keep the weekly split you committed to.

One codebase (Expo and React Native, TypeScript) makes the website and the iPhone and Android apps. Supabase holds accounts, data and videos.

## Run it on your computer

1. Install [Node.js](https://nodejs.org) (the LTS version).
2. In this folder: `npm install`
3. Copy `.env.example` to `.env.local` and fill in the two Supabase values.
4. `npm run web`. Without `.env.local` it starts in demo mode, with made-up people.

| Command | What it does |
| --- | --- |
| `npm run build:web` | Builds the website into `dist/`. Upload that folder to the host. Add `-- --demo` for the demo version. |
| `npm test` | Checks the streak, consistency and clip code |
| `npm run typecheck` | Checks types |

`tests/backend.test.ts` checks the privacy rules against a throwaway Supabase project. Do not point it at the real one: it creates accounts.

## Set up a new Supabase project

1. SQL Editor: paste `supabase/schema.sql` and run it once.
2. Authentication: turn off **Confirm email** on the Email provider while testing. The built-in mailer sends 2 emails an hour, so set up your own email sender before turning it back on.

If `supabase/migrations/` has files in it, run them after `schema.sql`, oldest first.

## Publishing changes

Pushing to `main` checks the code and publishes the website on GitHub Pages. The steps are in `.github/workflows/publish.yml`. If a check fails, the site stays as it was.

The site lives under `/kairo-mvp/`, the name of this repository, which the build gets from `KAIRO_BASE_URL`. Leave that unset when the site has its own domain.

Database changes never go in `schema.sql`, which is already live. Each one is a new file in `supabase/migrations/` named `YYYYMMDDHHMMSS_what_it_does.sql`. Supabase's GitHub integration runs new files when they reach `main`. Only add things in a migration, so the version of the site people have open keeps working. Each one has a matching file in `supabase/rollback/` that undoes it by hand.

This repository is public. The Supabase address and publishable key in it are meant to be public: the rules in `schema.sql` decide what anyone can read. Never commit a secret key or the database password.

## How things work

- **Name** (`src/lib/brand.json`): the app's name, in one place. The website build and `app.config.ts` read it too.
- **Design** (`src/ui/theme.ts`): every colour, size, corner and duration. Screens use these names and a test refuses raw values. Gold is never used for text.
- **Logo and icon** (`src/ui/Logo.tsx`, `scripts/icon.html`): traced from the team's 1024px logo, the only original. Icons come from Lucide through `scripts/icons.mjs`.
- **Usernames**: the database allows lowercase only and refuses a name that is taken, even when two people send it at once. Reserved names are in `private.reserved_usernames`.
- **Clips** (`src/lib/pack.ts`): a timelapse is 60 to 120 JPEG frames in one file, whatever the length of the workout. A clip is about 2 to 5 MB.
- **Week and streak** (`src/lib/stats.ts`): any training day counts toward the week, so a missed day can be made up. A streak only ends when a week falls short of its target. Split changes start the next day.
- **Privacy** (`supabase/schema.sql`): the database itself decides who sees what. Posts and their files are readable by the owner and accepted friends only. A private workout still counts as a day trained.
- **Ranking** (`src/lib/stats.ts`): the crew is ordered by the share of their own split each person has done this week.
- **Group chats**: anyone in a chat can add their own friends. Sharing a workout never widens who can open it.
- **New database features** stay hidden in the app until `schema_version()` in the database says they are there, so the site can go live first.
- **Reports** arrive in the `reports` table in Supabase.
- Files ending in `.web.ts(x)` are the browser version of the file next to them.

## Not done yet

- The iPhone app builds but has not been run on a phone. The camera (`src/ui/Capture.tsx`) and playback (`src/ui/Flipbook.tsx`) need testing there first.
- Push notifications, password reset by email, and saving a clip as a video inside the native app.
- For the App Store: a support page with a contact address, a filter for offensive text, and an app icon review.
