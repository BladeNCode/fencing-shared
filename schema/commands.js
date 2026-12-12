// What a referee's act writes to the log. Pure: aggregate and arguments in,
// an ordered list of `{ type, payload, at? }` out. Nothing is dispatched here.
//
// WHY THIS EXISTS
//
// bout.js says how events FOLD. This file says which events an ACT produces,
// and that is just as much shared domain as the fold. "A red card awards the
// opponent a point", "a double is two touches sharing a pairId", "withdrawing
// a red voids the point it awarded" — if each capture UI encoded those rules
// itself, the referee screen, a video-analyst screen and a competition hub
// would drift apart, and the log would mean different things depending on
// which app wrote it. They used to live inside Point Capture's page, testable
// only through a mounted component and a store.
//
// HOW TO USE IT
//
// Dispatch the returned events in order, awaiting each, and do not let
// another act's events land in the middle of a batch: order matters (a card
// before the point it awards) and a batch is one act. When an entry carries
// `at`, pass it as dispatch's occurredAt — a double's two touches must share
// one.
//
// Every function takes the bout's aggregate ({ bout, touches, officiating })
// as the fold produced it, and returns [] when the act makes no sense for it
// (no bout, a card that does not exist) rather than throwing: a UI can always
// call it, and a stale tap writes nothing.
//
// Same dependency profile as bout.js — vocabulary/ only, never Socle — so a
// Node process (a hub, an importer, a test) can run it.

import {
  TOUCH_SCORED, TOUCH_VOIDED, TOUCH_REINSTATED, CARD_ISSUED, CARD_REVOKED, CARD_REINSTATED,
  BOUT_COMPLETED, CLOCK_UPDATED,
} from '../vocabulary/events.js';
import { REASON_CORRECTION, REASON_CARD_WITHDRAWN, REASON_UNDO } from '../vocabulary/reasons.js';
import { newId as defaultNewId } from './ids.js';
import { isCardWithdrawn } from './bout.js';

const opponentOf = side => (side === 'A' ? 'B' : 'A');
const scoreOf = aggregate => ({ A: 0, B: 0, ...aggregate?.bout?.scoreAfter });

// `clock` is where the act happened on the match clock — what the referee saw,
// so the log can be reconciled against a video or a paper sheet later. Both
// fields are optional; an act logged without a clock simply has no stamp.
function clockStamp(clock) {
  const stamp = {};
  if (Number.isFinite(clock?.matchClockSeconds)) stamp.matchClockSeconds = Math.round(clock.matchClockSeconds);
  if (Number.isFinite(clock?.period)) stamp.period = clock.period;
  return stamp;
}

// One fencer scores. `scoreAfter` is computed here from the aggregate, and the
// fold sanitises it again on the way in.
export function scoreTouch(aggregate, { side, clock, newId = defaultNewId }) {
  const boutId = aggregate?.bout?.id;
  if (!boutId || (side !== 'A' && side !== 'B')) return [];
  const current = scoreOf(aggregate);
  return [{
    type: TOUCH_SCORED,
    payload: {
      boutId,
      touchId: newId(),
      scoredBy: side,
      valid: true,
      scoreAfter: { ...current, [side]: current[side] + 1 },
      ...clockStamp(clock),
    },
  }];
}

// Épée only, and genuinely simultaneous. Still two touch:scored events (one
// per fencer, so every consumer of scores keeps working unchanged), but they
// share a `pairId` and an occurredAt, and both carry the score *after both*
// counted. Nothing in the data says one arrived first, because nothing did —
// see recomputeScores in bout.js, which scores a pair atomically.
export function scoreDouble(aggregate, { clock, now = Date.now(), newId = defaultNewId }) {
  const boutId = aggregate?.bout?.id;
  if (!boutId) return [];
  const current = scoreOf(aggregate);
  const shared = {
    boutId,
    valid: true,
    pairId: newId(),
    scoreAfter: { A: current.A + 1, B: current.B + 1 },
    ...clockStamp(clock),
  };
  return ['A', 'B'].map(side => ({
    type: TOUCH_SCORED,
    payload: { ...shared, touchId: newId(), scoredBy: side },
    at: now,
  }));
}

// A card, and for a red the point it awards the opponent. The point is a real
// touch:scored linked by `awardedByCardId` — not a special case in the fold —
// so the running score, the log and voiding all treat it like any other
// touch, and the audit trail keeps both events.
export function issueCard(aggregate, { against, cardType, clock, newId = defaultNewId }) {
  const boutId = aggregate?.bout?.id;
  if (!boutId || (against !== 'A' && against !== 'B') || !cardType) return [];
  const cardId = newId();
  const stamp = clockStamp(clock);
  const events = [{
    type: CARD_ISSUED,
    payload: { boutId, against, cardType, cardId, ...stamp },
  }];
  if (cardType === 'red') {
    const scorer = opponentOf(against);
    const current = scoreOf(aggregate);
    events.push({
      type: TOUCH_SCORED,
      payload: {
        boutId,
        touchId: newId(),
        scoredBy: scorer,
        valid: true,
        scoreAfter: { ...current, [scorer]: current[scorer] + 1 },
        awardedBy: 'red-card',
        awardedByCardId: cardId,
        ...stamp,
      },
    });
  }
  return events;
}

// Withdraws one specific card — by its id, never by (side, cardType), which
// stops being unique the moment a fencer holds two reds. A red's point lives
// in its own touch:scored, so that touch is voided too, or the score keeps a
// point nobody holds a card for. Withdrawing an already-withdrawn card writes
// nothing.
export function withdrawCard(aggregate, { cardId, clock }) {
  const boutId = aggregate?.bout?.id;
  const officiating = aggregate?.officiating ?? [];
  const card = officiating.find(e => e.kind === 'card' && e.cardId === cardId);
  if (!boutId || !card) return [];
  if (isCardWithdrawn(officiating, cardId)) return [];

  const { against, cardType } = card;
  const events = [{
    type: CARD_REVOKED,
    payload: { boutId, against, cardType, targetCardId: cardId, ...clockStamp(clock) },
  }];
  const point = (aggregate.touches ?? []).find(t => !t.voided && t.awardedByCardId === cardId);
  if (point) {
    events.push({
      type: TOUCH_VOIDED,
      payload: { boutId, targetEventId: point.eventId, reason: REASON_CARD_WITHDRAWN },
    });
  }
  return events;
}

// Strikes touches from the record, by event id. A double is passed as both its
// halves: a half-voided double is not a thing. Already-voided touches are
// skipped so a repeated swipe writes nothing new.
export function voidTouches(aggregate, { eventIds }) {
  const boutId = aggregate?.bout?.id;
  if (!boutId) return [];
  const live = new Set((aggregate.touches ?? []).filter(t => !t.voided).map(t => t.eventId));
  return (eventIds ?? [])
    .filter(id => live.has(id))
    .map(targetEventId => ({
      type: TOUCH_VOIDED,
      payload: { boutId, targetEventId, reason: REASON_CORRECTION },
    }));
}

// Undo for voidTouches: the touches count again. Only touches currently
// voided are reinstated, so a repeated undo writes nothing.
export function reinstateTouches(aggregate, { eventIds }) {
  const boutId = aggregate?.bout?.id;
  if (!boutId) return [];
  const voided = new Set((aggregate.touches ?? []).filter(t => t.voided).map(t => t.eventId));
  return (eventIds ?? [])
    .filter(id => voided.has(id))
    .map(targetEventId => ({
      type: TOUCH_REINSTATED,
      payload: { boutId, targetEventId, reason: REASON_UNDO },
    }));
}

// Undo for withdrawCard: the card stands again, and for a red the point it
// awarded is reinstated too — one act, one undo, the mirror of withdrawing
// it. Writes nothing for a card that is not currently withdrawn.
export function reinstateCard(aggregate, { cardId }) {
  const boutId = aggregate?.bout?.id;
  const officiating = aggregate?.officiating ?? [];
  const card = officiating.find(e => e.kind === 'card' && e.cardId === cardId);
  if (!boutId || !card || !isCardWithdrawn(officiating, cardId)) return [];

  const events = [{
    type: CARD_REINSTATED,
    payload: { boutId, against: card.against, cardType: card.cardType, targetCardId: cardId, reason: REASON_UNDO },
  }];
  const point = (aggregate.touches ?? []).find(t => t.voided && t.awardedByCardId === cardId);
  if (point) {
    events.push({
      type: TOUCH_REINSTATED,
      payload: { boutId, targetEventId: point.eventId, reason: REASON_UNDO },
    });
  }
  return events;
}

// The bout is called. A status flag only: it locks nothing, and the log stays
// open to correction.
export function completeBout(aggregate) {
  const boutId = aggregate?.bout?.id;
  return boutId ? [{ type: BOUT_COMPLETED, payload: { boutId } }] : [];
}

// A clock transition — never a tick. `running` plus the event's own timestamp
// is enough to work out where the clock got to if the page died mid-exchange.
export function updateClock(aggregate, { period, remainingSeconds, running }) {
  const boutId = aggregate?.bout?.id;
  if (!boutId) return [];
  return [{
    type: CLOCK_UPDATED,
    payload: { boutId, period, remainingSeconds: Math.round(remainingSeconds), running: Boolean(running) },
  }];
}
