# Vocab learning

A web app for memorising vocabulary. It asks the words you are about to forget
or have forgotten (FSRS), and adds new ones only once you know the others well.
It keeps working if the connection drops, and syncs between devices if you sign
in with Google or GitHub.

Built with TypeScript, React, Hono and Cloudflare D1. Runs on Cloudflare's free plan.

## Development

Needs Node 22.18 or later.

```bash
npm install
```

```bash
cp .dev.vars.example .dev.vars
```

Put a random value in `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), then:

```bash
npm run dev
```

This opens the app and the API with a local database on http://localhost:5173.
The "development sign-in" button gives you an account without Google or GitHub.
It only exists here, not in production builds.

| Command | What it does |
|---|---|
| `npm run check` | Types, lint and all tests |
| `npm run preview` | Runs the production build locally |
| `npm run deploy` | Checks, builds and publishes by hand. Pushing to `main` does the same |
| `npm run train -- backup.json` | Fits the scheduling weights to an exported backup |

## Where things are

| Folder | Contents |
|---|---|
| `src/shared` | Types, limits, scheduling (FSRS) and statistics, used by both sides |
| `src/worker` | The API: sign-in and sync |
| `src/client/data` | Data on the device, sync, import and export |
| `src/client/quiz` | Quiz rules and answer checking |
| `src/client/views` | The pages |
| `migrations` | Database tables |

## More

- [Design and decisions](docs/rewrite-plan.md)
- [Putting it online](docs/deployment.md)
- Previous version: [readme](docs/old-readme.md), [walkthrough](docs/old-walkthrough.md)
