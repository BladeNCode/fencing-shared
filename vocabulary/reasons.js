// Stable codes for the optional `reason` on compensating events
// (`touch:voided`, `bout:deleted`, `bout:restored`). ZERO imports, same as
// events.js, and the same additive-only rule: a code is stored on the event
// and travels inside exported bouts, so it is protocol, not presentation.
//
// WHY CODES RATHER THAN SENTENCES
//
// Early builds stored English prose ('red card withdrawn', 'user voided from
// Capture'). Prose in a permanent log cannot be translated when shown, cannot
// be counted reliably by an analyst, and drifts whenever someone rewords it.
// A code is the fact; any wording belongs to the screen that displays it.
//
// Older events still carry those sentences, so a reader must treat an
// unrecognised reason as opaque free text — display it raw or not at all,
// and never reject the event.

// A touch was struck from the record to correct it: a mis-scored touch, a
// mistaken double, an entry on the wrong side.
export const REASON_CORRECTION = 'correction';

// The touch was the point a red card awarded, and that card was withdrawn.
export const REASON_CARD_WITHDRAWN = 'card-withdrawn';

// A bout was discarded by whoever holds it (`bout:deleted`).
export const REASON_DISCARDED = 'discarded';

// A discard was reversed straight afterwards (`bout:restored`).
export const REASON_UNDO = 'undo';
