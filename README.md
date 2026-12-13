# fencing-shared

Shared domain code for the bladencode fencing apps — Point Capture (bout
capture), Pret Compet (competition management) and Allez Train (training).
Built on [Socle](https://github.com/elforn/Socle) and submoduled into each app
rather than published as a package.

## The boundary that matters

Folder names describe subject. They do not describe **dependency profile**,
which is the real boundary and the one that breaks things when crossed.
`boundaries.test.js` enforces it:

| Folder | Imports | Why |
|---|---|---|
| `vocabulary/` | **nothing at all** | The event contract. Must load anywhere — a reducer, a build script, a validator, a Node process folding logs with no DOM. |
| `schema/` | `vocabulary/` only, **never Socle** | Pure folds and commands. Keeps the domain usable by consumers that are not components. |
| `capture/` | `socle/...`, `schema/`, `vocabulary/` | Components. The only folder allowed to need `AppElement`. |

So two folders look alike and are not: **`vocabulary/` is the protocol,
`schema/` is the behaviour.** Only the protocol carries the additive-only rule.
Nothing here is IDB schema — that lives in Socle's `core/idb/`.

## Contents

- **`vocabulary/events.js`** — the event-type contract. Zero imports.
  **Changes are additive only.** Never rename or repurpose a type: the log is
  replayed in full on every boot, so a rename does not rename past events, it
  orphans them, and repurposing one reinterprets history with no error
  anywhere. Add a type and keep the old handler.
- **`vocabulary/reasons.js`** — stable codes for the `reason` on compensating
  events (`correction`, `card-withdrawn`, `discarded`, `undo`). Same
  additive-only rule. Older events carry English prose here; treat an
  unknown reason as opaque text.
- **`schema/bout.js`** — `applyBoutEvent(aggregate, event)`, the pure fold of
  one bout's `{ bout, touches, officiating, clock }` from its events. Store-
  free, DOM-free, no opinion about where the result lives. Returns the
  *identical* object when an event changes nothing.
- **`schema/commands.js`** — what a referee's act writes: `scoreTouch`,
  `scoreDouble`, `issueCard`, `withdrawCard`, `voidTouches`, `completeBout`,
  `updateClock`. Pure — aggregate in, ordered `{ type, payload, at? }` out,
  nothing dispatched. This is where "a red card awards a real touch",
  "a double is two touches sharing a `pairId`" and "withdrawing a red voids
  its point" live, so every capture UI applies them identically. Dispatch the
  results in order, awaiting each, never interleaved with another batch.
- **`schema/ids.js`** — `newId()`, for the caller-supplied ids every
  referenceable entity carries. Works without a secure context.
- **`schema/reducer.js`** — ⚠ **Point Capture's state shape, not shared API.**
  A flat `boutId`-keyed placement. A second app should import `applyBoutEvent`
  and write its own, because this shape does not serve pools, DE brackets or
  training sessions. If a second consumer needs it, this file moves into Point
  Capture — it does not grow a path parameter.
- **`capture/bout-capture.js`** — the whole capture screen, store-free.
  Properties in (`bout`, `touches`, `officiating`, `clock`, `soundPrefs`,
  `warnMarks`); events out (`bout-events`, `sound-prefs-change`,
  `capture-exit`). The host app reads its own state, hands one bout's slices
  in, and dispatches what comes out — so an app whose bouts live under pools,
  or whose log goes to a hub, hosts the same screen.
- **`capture/`** parts — `touch-target`, `match-timer`, `card-rack`,
  `card-picker`, `bout-log` (+ the pure `bout-log-entries`),
  `clock-sound-settings`, plus `sound`, `haptics` and `format`. The cue
  vocabulary is expected to diverge per app; when it does, the constants move
  into the app and the mechanism stays.
- **`capture/palette.js`** — the capture screen's fixed colours (fencer
  fields, clock band, running flood, pending amber, card fills). Applied by
  each component to its own `:host`, so the screen is identical in every app
  and in either theme. Deliberately not themeable.
- **`strings/en.js`** — English defaults for everything above, zero imports.
  Each app registers them. Every user-visible string goes through `t()`, and
  each sentence is one key — never fragments glued together.
- **`visualization/`**, **`sharing/`** — not yet built.

## Using it from an app

Requires **Socle 1.4.0+**, which ships the `socle/` specifier.

```bash
git submodule add https://github.com/BladeNCode/fencing-shared.git app/shared
```

`app/shared`, not `_lib/`. `socle update` replaces `_lib/` without warning, so
app code there is guaranteed eventual data loss; `app/` is never touched.

Then in the app's `vitest.config.js`, which is app-owned:

```js
resolve: { alias: { socle: fileURLToPath(new URL('./_lib', import.meta.url)) } },
test:    { include: [..., 'app/shared/**/*.test.js'] },
```

Register the strings in the app's `app/strings.js`:

```js
import { en as sharedEn } from './shared/strings/en.js';
defineStrings(sharedEn);
```

Without that, `t()` returns the key itself and components render
`card-picker.cancel` on a button with nothing reporting a problem.

## Tests

Split by layer, because only one layer needs an app.

```bash
npm install && npm test     # vocabulary/, schema/, strings/, boundaries
```

Those layers import nothing from Socle, so they run here with only `vitest` and
`eslint` installed. `capture/` is excluded deliberately — those components need
`AppElement` and a DOM, so they run inside each consuming app via its
`app/shared/**/*.test.js` glob, against that app's library version. That is how
library drift surfaces at the consumer.

This repo's CI runs them too, by borrowing a consumer: its `capture` job checks
out point-capture, puts the commit under test into its `app/shared`, and runs
`npx vitest run app/shared` there. So a change is tested before any app bumps
to it. To do the same locally, run that command from an app whose `app/shared`
holds your working copy.

There is deliberately **no Socle dependency here, not even a dev one.** A
`file:` path to one app's `_lib/` would pin shared code to that app's copy and
destroy the drift signal the arrangement exists to produce.

If a `schema/` test ever needs `boot()` or a DOM, the domain logic has regrown
a dependency on an app's state shape — fix the code, not the test.

## Versioning

Tagged with semver (`v0.1.0`, …), recorded in [CHANGELOG.md](CHANGELOG.md),
with the same number in `package.json`. Apps pin by submodule commit as before;
the tag gives that commit a name, and an app's submodule bump says which
version it moves to (`chore: bump the shared submodule to v0.1.1 — …`).

**The public surface** — what a version number promises about:

- `vocabulary/` — event types and reason codes. **Additive only, at any
  version**: renaming or repurposing one rewrites stored history, so no
  version bump can license it.
- `schema/` — the fold's aggregate shape (`{ bout, touches, officiating,
  clock }`), `applyBoutEvent`, and every export of `commands.js`.
- `capture/` — each component's properties, methods and emitted events, as
  documented at the top of its file (`<bout-capture>` above all).
- `strings/en.js` — its keys. A consumer may override them.

**Before 1.0** — while the second consumer is still being built:

- **minor** (`0.x.0`) for a breaking change to the surface above;
- **patch** (`0.x.y`) for anything else: fixes, additions, internals, tests.

A changelog entry for a minor names what breaks and what a consumer has to
change. 1.0 is when a second app consumes it and the surface has held still
long enough to promise more.

## Licence

[Mozilla Public License 2.0](LICENSE). Per-file copyleft: modifications to
these files stay open, while combining them with other code does not oblige you
to open that.
