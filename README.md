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
| `schema/` | `vocabulary/` only, **never Socle** | Pure folds. Keeps `applyBoutEvent` usable by consumers that are not components. |
| `capture/` | `socle/...` | Components. The only folder allowed to need `AppElement`. |

So two folders look alike and are not: **`vocabulary/` is the protocol,
`schema/` is the behaviour.** Only the protocol carries the additive-only rule.
Nothing here is IDB schema — that lives in Socle's `core/idb/`.

## Contents

- **`vocabulary/events.js`** — the event-type contract. Zero imports.
  **Changes are additive only.** Never rename or repurpose a type: the log is
  replayed in full on every boot, so a rename does not rename past events, it
  orphans them, and repurposing one reinterprets history with no error
  anywhere. Add a type and keep the old handler.
- **`schema/bout.js`** — `applyBoutEvent(aggregate, event)`, the pure fold of
  one bout's `{ bout, touches, officiating, clock }` from its events. Store-
  free, DOM-free, no opinion about where the result lives. Returns the
  *identical* object when an event changes nothing.
- **`schema/reducer.js`** — ⚠ **Point Capture's state shape, not shared API.**
  A flat `boutId`-keyed placement. A second app should import `applyBoutEvent`
  and write its own, because this shape does not serve pools, DE brackets or
  training sessions. If a second consumer needs it, this file moves into Point
  Capture — it does not grow a path parameter.
- **`capture/`** — `touch-target`, `match-timer`, `card-rack`, `card-picker`,
  plus `sound` and `haptics`. The cue vocabulary is expected to diverge per
  app; when it does, the constants move into the app and the mechanism stays.
- **`strings/en.js`** — English defaults, zero imports. Each app registers them.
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

There is deliberately **no Socle dependency here, not even a dev one.** A
`file:` path to one app's `_lib/` would pin shared code to that app's copy and
destroy the drift signal the arrangement exists to produce.

If a `schema/` test ever needs `boot()` or a DOM, the domain logic has regrown
a dependency on an app's state shape — fix the code, not the test.

## Licence

[Mozilla Public License 2.0](LICENSE). Per-file copyleft: modifications to
these files stay open, while combining them with other code does not oblige you
to open that.
