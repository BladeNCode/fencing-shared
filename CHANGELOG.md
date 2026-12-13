# Changelog

What changed in `fencing-shared`, by version. The versioning rules — what
counts as the public surface, and what a minor or a patch means before 1.0 —
are in the [README](README.md#versioning).

## 0.1.2 — 2026-12-13

Review follow-ups to 0.1.1; no change to the public surface.

### Changed

- `<bout-capture>`: `_markPending` renamed `_notePendingActs` (it records the
  acts of a halt; `_syncPending` sets the marks), and its list is created
  once in `subscribe()`.
- CI: the workflow's token is read-only (`permissions: contents: read`).

### Added

- Tests: voiding a double puts out both sides' marks; restarting the clock
  puts every mark out and a later reinstatement cannot relight one. The
  card-picker's ceiling test now bypasses the button through the DOM rather
  than calling a private method.

## 0.1.1 — 2026-12-13

### Fixed

- `<bout-capture>`: voiding the touch that lit a side's amber "changed since
  the clock stopped" mark now puts the mark out, and Undo relights it. The
  same holds for a card's mark on the rack when the card is withdrawn — a
  red's point included. The marks are now derived from the touches and cards
  of the current halt rather than set once and left until the clock restarts.

### Added

- `card-picker.test.js`: the picker's own tests (paging, the held-card
  ceiling, label safety, Escape/Cancel). Branch coverage 49% → 90%.
- CI: a `capture` job runs the `capture/` tests inside point-capture, against
  its Socle, so a change here is tested before any app bumps to it.
- Versioning: this changelog, semver tags, and a `version` in `package.json`.

## 0.1.0 — 2026-12-12

The first tagged version, at `061e6be`, backfilled — what Point Capture 0.5.0
and 0.5.1 ship. Everything before it is summarised here rather than split
into versions that were never named.

### Vocabulary

- Event types: `bout:created`, `bout:completed`, `bout:deleted`,
  `bout:restored`, `touch:scored`, `touch:voided`, `touch:reinstated`,
  `card:issued`, `card:revoked`, `card:reinstated`, `timeout:called`,
  `priority:assigned`, `clock:updated`.
- Stable `reason` codes for compensating events (`reasons.js`); older events'
  English reasons stay valid as opaque text.

### Schema

- `applyBoutEvent`: the per-bout fold into `{ bout, touches, officiating,
  clock }`. Scores are always counted from surviving valid touches; a
  touch's own `scoreAfter` is kept as evidence and never read.
  `reducer.js` re-exports it with `sharedReducer`, which places bouts in a
  flat `state.bouts` — Point Capture's placement, not a universal one.
- `commands.js`: the pure acts — `scoreTouch`, `scoreDouble`, `issueCard`,
  `withdrawCard`, `voidTouches`, `reinstateTouches`, `reinstateCard`,
  `completeBout`, `updateClock`.
- `ids.js`: caller-supplied ids for anything referenceable.

### Capture

- `<bout-capture>`: the store-free capture screen — properties in,
  `bout-events` / `capture-exit` / `sound-prefs-change` out. With its parts:
  `<touch-target>`, `<match-timer>`, `<card-rack>`, `<card-picker>`,
  `<bout-log>`, `<clock-sound-settings>`; fixed capture colours in
  `palette.js`; clock sounds and haptics.

### Strings

- `strings/en.js`: English for everything above.
