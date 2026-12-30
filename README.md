# Vocab learning

A web app for memorising vocabulary. It asks the words you are about to forget
or have forgotten (FSRS), and adds new ones only once you know the others well.
It keeps working if the connection drops, and syncs between devices if you sign
in with Google or GitHub.

Built with TypeScript, React, Hono and Cloudflare D1. Runs on Cloudflare's free plan.

## Why it works this way

**A right answer counts, even after 20 wrong guesses.** You have to type the exact
word, so the chance of hitting it by accident is close to zero. If you get there in
the end, the word was somewhere in your head, and that is what the app needs to know.
Wrong guesses on the way there would not change the scheduling much, so they are not
recorded. Only asking for the answer counts as not remembering.

The exception is an article such as *der*, *die* or *das*, which you can find by
trying all three. The app accepts this and still counts the word as remembered.

**A close miss counts for something.** If you ask for the answer after a guess that was
nearly right, you knew more than someone who drew a blank. It is still a miss, but the
word comes back a little later and is not marked as so difficult: a quarter of the way
from a wrong answer to a right one. That quarter is an estimate, not fitted to data.

Close means at most one mistake for every four letters, and never more than three. The
article, accents, capitals and spaces are ignored. Another word from your list is
a mix-up, so it does not count. The app says "Almost!" so you can try again first.

**New words wait until you know the others well.** A quiz first asks the words you
have less than a 90% chance of remembering. New words only get the places that are
left. Otherwise a long list would keep bringing new words, and the ones you have
already met would not come back until the end of it. There is no daily limit: new
words soon need repeating, and then hold back the next ones.

**New words are asked before they are shown.** You may know one already. If not, show
the answer: it stays until you continue, so you can take your time to learn it. For
words you have seen before, it disappears after a few seconds.

**How well a word is known depends on how long you will remember it.** The bar next to
each language counts a word as well known once it would take a month for your chance of
remembering it to fall to 90%, as familiar from a week, and as shaky below that. The
chance right now would say little: it is near 100% for any word you have just answered.
So a well-known word can still be one to review now, which is counted separately.

**The colours in the calendar have fixed steps.** They change at 1, 20, 40 and 80
revisions in a day, and a quiz has 20 words by default. If they depended on your busiest
day instead, one huge day would make all the others look idle.

**The arrows make yesterday a goal.** Today is compared with all of yesterday, so its arrow
stays red until you have done as much, and pointing at it shows what is left. The last
7 days are compared with the 7 before, and always run up to now: a week from Monday would
start over at 0, and look behind until its last day. A difference of up to 5% shows as equal.

**The levels are compared with 7 days ago, for the words you have now.** Adding or deleting
words is therefore no change by itself. Only the arrow of the well-known words has a colour,
because the others can move for good and bad reasons: there are fewer familiar words when
some are forgotten, but also when some become well known.

**Time spent is worked out from your answers, not measured.** Each word counts for the
time since the one before it. If that is more than 90 seconds, you were probably doing
something else, so the word counts for 7 seconds instead, which is typical. This needs no
timer, and also covers revisions from before the app showed it. It is an estimate: a word
you try for more than 90 seconds counts as a break, and typing missed words again at the
end of a quiz is left out.

**The algorithm decides when to repeat a word.** There are no settings for how well or
how far ahead you want to remember, because these are hard to judge yourself.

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
