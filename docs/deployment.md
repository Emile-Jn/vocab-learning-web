# Putting the app online

Everything runs on Cloudflare's free Workers plan. Do the steps in order, from
the project folder. No card is needed, and without a paid plan you cannot be
billed: requests above the free limits fail until 00:00 UTC.

**Status on 28 December 2026:** online at https://vocab-learning.estime-kimonos-38.workers.dev with
GitHub and Google sign-in configured.

## 0. If the old app is already online

The new Worker has the same name as the old one, `vocab-learning`, so deploying
it **replaces the old app at the same address**. Check the
[Workers list](https://dash.cloudflare.com/?to=/:account/workers-and-pages)
in the dashboard first. If `vocab-learning` is there:

1. Open the old app on each device you use, and choose **Export backup** in its settings.
2. Keep the files. You can import them in the new app under Settings → Backup.
   Importing the same file twice adds nothing twice.

Deploying does not delete the old KV storage.

## 1. Sign in and create the database

```bash
npx wrangler login
```

```bash
npx wrangler d1 create vocab-learning --location weur
```

`weur` is Western Europe. Choose the region closest to you: `weur`, `eeur`,
`wnam`, `enam`, `apac` or `oc`. It cannot be changed later.

Copy the `database_id` it prints into `wrangler.jsonc`, replacing the zeros. If
Wrangler offers to edit the file itself, decline, or it adds a second entry.

Create the tables:

```bash
npm run db:migrate:remote
```

## 2. First deployment

```bash
npm run deploy
```

This runs all checks, builds, and uploads. Wrangler prints the address, such as
`https://vocab-learning.<your-subdomain>.workers.dev`. The app now works without
an account; the next steps add sign-in.

Put that address in `APP_ORIGIN` in `wrangler.jsonc`, and deploy once more. It lets
the Worker prepare sign-in while it starts, where the 10 ms limit doesn't apply.

## 3. Create the sign-in apps

Replace `<address>` with the full address from step 2, starting with `https://`.

**GitHub**: [Settings → Developer settings → OAuth Apps](https://github.com/settings/developers) → New OAuth App

- Homepage URL: `<address>`
- Authorization callback URL: `<address>/api/auth/callback/github`
- Then choose **Generate a new client secret**.

**Google**: [Google Cloud console → Google Auth Platform](https://console.cloud.google.com/auth/clients)

- Create a project, and fill in the consent screen with the audience **External**.
- Create a client of type **Web application** with the authorised redirect URI
  `<address>/api/auth/callback/google`.
- Under **Audience**, publish the app. In testing mode, only the test users you
  list can sign in. The app only asks for name and email address.

You can set up only one of the two. The other button then stays hidden.

## 4. Store the secrets

Each command asks for the value. Paste it there, never into a file in the repository.

First, a random key that protects the sessions. This creates and stores one
without showing it:

```bash
openssl rand -base64 32 | npx wrangler secret put BETTER_AUTH_SECRET
```

```bash
npx wrangler secret put GITHUB_CLIENT_ID
```

```bash
npx wrangler secret put GITHUB_CLIENT_SECRET
```

```bash
npx wrangler secret put GOOGLE_CLIENT_ID
```

```bash
npx wrangler secret put GOOGLE_CLIENT_SECRET
```

They take effect within a minute or two. Until then, some sign-ins can fail with
"Provider not found". Changing `BETTER_AUTH_SECRET` later signs everyone out.

## 5. Check it

1. Sign in with each provider.
2. Add a word on one device, then open the app on another: it should be there.
3. Switch off the network, answer a few words, and switch it on again. The dot
   next to the title turns green once everything is sent.
4. **Check the CPU time of sign-in.** The free plan allows 10 ms per request. In
   the dashboard, open the Worker → Observability, and look at the CPU time of
   `/api/auth/callback/...` and `/api/sync`. Occasional peaks are tolerated;
   regular ones are not, and show up as error 1102.

   Measured on 28 December 2026: `/api/sync` 3 to 10 ms, and up to 16 ms after a break. Signing in takes 7 to 39 ms in a
   freshly started copy of the Worker. None of the recorded requests was refused.

## 6. Publish on every push

In the dashboard, open the Worker `vocab-learning` → Settings → Builds → Git
repository → **Connect**, and choose the GitHub repository with these settings:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Build command | `npm run check && npm run build` |
| Deploy command | `npx wrangler deploy` |
| Enable Preview builds | off |
| Path (under Advanced settings) | `/` |

Every push to `main` then runs all checks, builds and publishes. If a check
fails, the site stays on the previous version. The result is shown next to the
commit on GitHub, and in the dashboard under Deployments.

## Later

| Task | Command |
|---|---|
| Publish a new version | `git push` on `main` |
| Publish without pushing | `npm run deploy` |
| Update the tables, if `migrations/` has new files (before pushing) | `npm run db:migrate:remote` |
| Go back to the previous version | `npx wrangler rollback` |
| Back up the whole database | `npx wrangler d1 export vocab-learning --remote --output=./vocab_backup.sql` |

D1 also keeps its own history, 7 days on the free plan (`npx wrangler d1
time-travel`). Database exports contain users' names and email addresses, so
keep them out of the repository (`vocab_backup*` is ignored by git).

If you add your own domain, change `APP_ORIGIN`, and add its callback addresses to the Google and GitHub
apps too.
