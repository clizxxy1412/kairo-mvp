# Repeat

Repeat was called Kairo until version 2. The repository, the web address, the store identifiers and the `KAIRO_*` settings keep the old name on purpose, because changing them would break what people already have.

Film a timelapse of your workout, post it to your friends, and keep your streak going.

One codebase (Expo and React Native, TypeScript) makes the website and the iPhone and Android apps. Supabase holds accounts, data and videos.

## Run it on your computer

1. Install [Node.js](https://nodejs.org) (the LTS version).
2. In this folder: `npm install`
3. Copy `.env.example` to `.env.local` and fill in the two Supabase values.
4. `npm run web`. Without `.env.local` it starts in demo mode, with made-up people.

| Command | What it does |
| --- | --- |
| `npm run build:web` | Builds the website into `dist/`. Upload that folder to the host. Add `-- --demo` for the demo version. |
| `npm test` | Checks the streak, ranking and clip code |
| `npm run typecheck` | Checks types |

`tests/backend.test.ts` checks the privacy, invite and moderation rules against a throwaway Supabase project. Do not point it at the real one: it creates accounts.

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
- **Opening** (`src/ui/Launch.tsx`): the plate and fork in `public/index.html` and `assets/splash-icon.png` is 100 points wide, the same as the first frame of the animation. Change them together.
- **Usernames**: the database allows lowercase only and refuses a name that is taken, even when two people send it at once. Reserved names are in `private.reserved_usernames`.
- **Clips** (`src/lib/pack.ts`): a timelapse is 60 to 120 JPEG frames in one file, whatever the length of the workout. A clip is about 2 to 5 MB.
- **Clips through the day** (`src/lib/outbox.ts`): a clip is written to the phone when filming stops, then uploaded, and leaves the phone only once the server has it. Its id is made on the phone, so sending it twice stores it once.
- **The daily video** (`src/lib/daily.ts`, `src/lib/postDay.ts`): the phone joins a day's clips into one file of at most about 180 frames. `post_daily` in the database is the only way to post one, and a unique index allows one per person per day. A clip belongs to the day filming started, on the phone's calendar at that moment.
- **Posting by itself** is off until someone turns it on in settings. It happens the next time the app opens after the day ends, because there is no server job.
- **Music** (`src/lib/music.ts`): screens only use the `MusicLibrary` interface. The starter tracks are computed from scratch by `scripts/music.py`, so the team owns them.
- **Week and streak** (`private.runs_of` in `supabase/migrations/20261231030000_daily_video.sql`): the database counts days in a row in each person's own time zone. Any clip counts, private ones too. One repair a month is free. `src/lib/stats.ts` does the same for the demo.
- **Privacy** (`supabase/schema.sql`): the database itself decides who sees what. Posts and their files are readable by the owner and accepted friends only. A private workout still counts as a day trained.
- **Ranking** (`src/lib/stats.ts`): the crew is ordered by days with a post this week.
- **Weekly splits** left the app in version 2. The `splits` table and `save_split` stay in the database so nobody's history is lost.
- **Focus**: `posts.workout` holds the optional answer to "What's your focus?".
- **Group chats**: anyone in a chat can add their own friends. Sharing a workout never widens who can open it.
- **Direct messages** are chats with a `direct_key`, so two people never have more than one. Only friends can write, nobody can be added, and the chat goes when either account does.
- **Text on a clip** and how long a photo shows are columns on `clips`. Posting writes them into the header of the day's file (`src/lib/pack.ts`), so the pictures are never changed. `ClipText.tsx` draws the text in the app and `exportClip.web.ts` draws it into a saved video, both from `src/ui/say.ts`.
- **Opening** (`src/ui/Launch.tsx`): in a browser the plate starts falling from `public/index.html` before the code has loaded, so the sizes in both have to match.
- **Swiping right** to leave a screen (`src/ui/SwipeBack.tsx`) is for the browser and Android. iPhones do it themselves in the native app.
- **New database features** stay hidden in the app until `schema_version()` in the database says they are there, so the site can go live first.
- **Admins**: in Supabase > SQL Editor run `select private.make_admin('username');`. That person then has Settings > Admin, with reports, the invite switch, club codes and the waitlist. The database checks every one of those calls.
- **Invites** (`supabase/migrations/20261231040000_social_invites_safety.sql`): off until an admin turns them on. A check on new accounts in the database enforces them, so no app or script can skip it. Limits live in `private.config`. The app sends no emails, so whoever lets people in from the waitlist emails them.
- **Moderation**: two reports from different people hide a post until an admin decides. Words that are always refused are in `private.blocked_words`. Pictures and video are not scanned.
- **Online** means the app was open in the last two and a half minutes. Friends only get a yes or no, never a time.
- **App store review**: `scripts/reviewer.mjs` makes an account with sample friends and posts.
- **Premium** (`supabase/migrations/20270102010000_premium_stats_ads.sql`): hidden until an admin turns on Show Premium. The phone hands a receipt to the `purchases` function in `supabase/functions/`, which checks Apple's signature or asks Google, and only then calls `record_subscription`. Renewals, cancellations and refunds arrive there straight from the stores. Nothing in the app can grant Premium. An admin can gift it.
- **Selling Premium** needs, once: the products `premium_monthly` and `premium_yearly` in App Store Connect and Google Play, each with a price and a free trial. Then in Supabase > Edge Functions > Secrets: `APPLE_APP_ID` (the app's number), `GOOGLE_SERVICE_ACCOUNT` (the key file's contents) and `GOOGLE_PUSH_KEY` (any long random text). Then the addresses the stores send news to: `…/functions/v1/purchases/apple` and `…/functions/v1/purchases/google?key=<GOOGLE_PUSH_KEY>`. Until then the function answers "Not set up".
- **The Premium badge** only says someone pays. The verified tick is separate, given by hand in Settings > Admin.
- **Usage counts** (`private.events`): one row per person, day and kind of event, from a fixed list of words. Never add anything a person typed or filmed.
- **Ads**: off. One after every 8 posts (`src/lib/ads.ts`), never with Premium or in the first 7 days. Ads are rows in `private.ads`, whose kinds leave out diet pills and weight loss on purpose.
- **Creators and Discover** (`supabase/migrations/20270102020000_creators_discover.sql`): off until an admin turns on Discover. Premium members ask in Settings > Creator account, and an admin says yes or no. Only then can they set a post to `public`. The "see posts" rule is what keeps everything else with friends, and turning Discover off takes public posts away from strangers at once. Public posts are never in the friends feed. Strangers can give props but not comment.
- **The order in Discover** is one query, `discover()`: how new, props per person who saw it, words in common with your own focus, and a small plus for Premium. Nothing about bodies, ever.
- **Paid partnership** (`posts.paid` and `partner`) shows wherever the post does. `postDaily` keeps a new post private until the label is on it.
- Files ending in `.web.ts(x)` are the browser version of the file next to them.

## Not done yet

- The iPhone app builds but has not been run on a phone. The camera (`src/ui/Capture.tsx`) and playback (`src/ui/Flipbook.tsx`) need testing there first.
- Buying Premium has been tested with made-up receipts only. It needs the store accounts above and a real phone.
- Push notifications, password reset by email, and saving a clip as a video inside the native app.
- For the App Store: a support page with a contact address, scanning of pictures and video, and an app icon review.
