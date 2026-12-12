// The event vocabulary shared by the bladencode fencing apps. ZERO imports,
// deliberately —
// not even Socle. This is the contract three independently-deployed apps agree
// on, so it must be loadable by anything: a reducer, a build script, a test, a
// future import/export validator.
//
// ─────────────────────────────────────────────────────────────────────────────
// THE ONE RULE: CHANGES ARE ADDITIVE ONLY.
//
// Never rename a type. Never repurpose one. Never delete a handler for one.
//
// The event log is append-only and replayed in full on every boot, so a type
// is not a message that gets delivered and forgotten — it is a permanent part
// of how history is interpreted. Renaming `touch:scored` does not rename past
// events; it orphans every one of them, and they stop counting toward scores
// that were correct yesterday. Repurposing one is worse: old events are then
// reinterpreted under new rules, silently, with no error anywhere and no way
// to tell which records were affected.
//
// To change the meaning of something, add a new type and keep handling the old
// one forever. The cost of a permanently-retained handler is a few lines. The
// cost of a rename is unrecoverable data corruption discovered months later.
// ─────────────────────────────────────────────────────────────────────────────
//
// WHY THESE NAMES ARE A PROTOCOL
//
// The three apps exchange slices of each other's event logs, and they ship
// independently — no lockstep releases. That works because an app stores and
// re-shares events it cannot interpret, and reinterprets them retroactively if
// it later learns how (see schema/reducer.test.js, which pins this). So an app
// receiving `training:drillLogged` keeps it intact even though it means nothing
// to it. That only holds while the names are stable.

// ── Bout lifecycle ──────────────────────────────────────────────────────────
// `bout:deleted` is a soft delete carrying `targetId` rather than `boutId`:
// the row stays in the log and is marked, because the log is append-only and
// "this bout was discarded" is itself a fact worth keeping.
//
// `bout:restored` is its compensating event, added for an undo-from-toast
// flow (swipe-to-delete, Undo within a few seconds) rather than invented
// speculatively — same addressing (`targetId`), same "the discard is itself
// a fact worth keeping" reasoning: restoring doesn't erase that a delete was
// ever dispatched, it just adds a later event saying it was reversed.
export const BOUT_CREATED   = 'bout:created';
export const BOUT_COMPLETED = 'bout:completed';
export const BOUT_DELETED   = 'bout:deleted';
export const BOUT_RESTORED  = 'bout:restored';

// ── Scoring ─────────────────────────────────────────────────────────────────
// `touch:scored` carries `scoreAfter`: the score the capturing device showed
// after this touch. It is kept as evidence and never trusted — the fold
// derives every score by counting surviving valid touches (see
// schema/bout.js, SCORES ARE ALWAYS DERIVED).
//
// Touches sharing a `pairId` landed simultaneously (an épée double) and are
// scored atomically — both carry the score after both counted, so neither
// reads as having arrived first.
//
// `touch:voided` is a compensating event, never a deletion, so "a touch was
// awarded then withdrawn" stays readable.
//
// `touch:reinstated` compensates a void (`targetEventId`, like the void it
// reverses). Added for undo-from-toast, on the precedent of bout:restored:
// undoing a void does not erase that the void happened, it records a later
// fact saying it was reversed.
export const TOUCH_SCORED = 'touch:scored';
export const TOUCH_VOIDED = 'touch:voided';
export const TOUCH_REINSTATED = 'touch:reinstated';

// ── Officiating ─────────────────────────────────────────────────────────────
// Cards carry a caller-supplied `cardId`. The store's event id does not exist
// yet at dispatch time, so an event cannot use it to point at something it is
// creating in the same breath — a red card and the point it awards, say. And
// matching on shape (side + card type) is ambiguous the moment a fencer holds
// two of the same thing, which is exactly how withdrawing one red card came to
// strike the wrong rows.
//
// `card:reinstated` compensates a withdrawal (`targetCardId`), for the same
// undo-from-toast reason as touch:reinstated. A red card's point is
// reinstated separately, by its own touch:reinstated — the same split as
// withdrawing it.
export const CARD_ISSUED   = 'card:issued';
export const CARD_REVOKED  = 'card:revoked';
export const CARD_REINSTATED = 'card:reinstated';
export const TIMEOUT_CALLED = 'timeout:called';

// Overtime / sudden-death tie-break assignment only — not a per-touch
// right-of-way call.
export const PRIORITY_ASSIGNED = 'priority:assigned';

// ── Clock ───────────────────────────────────────────────────────────────────
// The match clock is UI-local while it ticks — dispatching every tick would be
// absurd — but its transitions are persisted, so a reload or a bout resumed
// from the list comes back where it was left.
export const CLOCK_UPDATED = 'clock:updated';

// Every shared type, for tests and tooling that need to enumerate them.
// An app's own types are deliberately absent: this is the shared contract, and
// an app-local type that appears here has stopped being app-local.
export const SHARED_EVENT_TYPES = Object.freeze([
  BOUT_CREATED,
  BOUT_COMPLETED,
  BOUT_DELETED,
  BOUT_RESTORED,
  TOUCH_SCORED,
  TOUCH_VOIDED,
  TOUCH_REINSTATED,
  CARD_ISSUED,
  CARD_REVOKED,
  CARD_REINSTATED,
  TIMEOUT_CALLED,
  PRIORITY_ASSIGNED,
  CLOCK_UPDATED,
]);
