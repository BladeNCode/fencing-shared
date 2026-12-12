// The act -> events rules, checked by folding what they produce. Asserting on
// the folded aggregate rather than only on payloads is deliberate: a command is
// right when the bout it leads to is right.
import { describe, it, expect } from 'vitest';
import { applyBoutEvent } from './bout.js';
import {
  scoreTouch, scoreDouble, issueCard, withdrawCard, voidTouches, completeBout, updateClock,
  reinstateTouches, reinstateCard,
} from './commands.js';
import { BOUT_CREATED, TOUCH_SCORED, TOUCH_VOIDED, CARD_ISSUED, CARD_REVOKED } from '../vocabulary/events.js';
import { REASON_CORRECTION, REASON_CARD_WITHDRAWN } from '../vocabulary/reasons.js';

let seq = 0;
const ids = () => { let n = 0; return () => `id${n += 1}`; };

// Folds commands the way an app would dispatch them: in order, each event
// given its own store id and timestamp (or the shared `at` when supplied).
function run(aggregate, events) {
  return events.reduce((agg, { type, payload, at }) => {
    seq += 1;
    return applyBoutEvent(agg, { id: `ev${seq}`, type, payload, occurredAt: at ?? seq });
  }, aggregate);
}

const fresh = () => run({}, [{ type: BOUT_CREATED, payload: { boutId: 'b1', weapon: 'epee', participants: {} } }]);
const clock = { matchClockSeconds: 95.4, period: 2 };

describe('scoreTouch', () => {
  it('scores one side and stamps the clock', () => {
    const events = scoreTouch(fresh(), { side: 'B', clock, newId: ids() });
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe(TOUCH_SCORED);
    expect(events[0].payload).toMatchObject({ boutId: 'b1', scoredBy: 'B', valid: true, touchId: 'id1', matchClockSeconds: 95, period: 2 });
    expect(run(fresh(), events).bout.scoreAfter).toEqual({ A: 0, B: 1 });
  });

  it('builds on the current score', () => {
    let agg = fresh();
    agg = run(agg, scoreTouch(agg, { side: 'A' }));
    agg = run(agg, scoreTouch(agg, { side: 'A' }));
    expect(agg.bout.scoreAfter).toEqual({ A: 2, B: 0 });
  });

  it('writes nothing without a bout or with an unknown side', () => {
    expect(scoreTouch({}, { side: 'A' })).toEqual([]);
    expect(scoreTouch(fresh(), { side: 'C' })).toEqual([]);
  });

  it('omits the clock stamp when there is no clock', () => {
    const [{ payload }] = scoreTouch(fresh(), { side: 'A' });
    expect(payload).not.toHaveProperty('matchClockSeconds');
    expect(payload).not.toHaveProperty('period');
  });
});

describe('scoreDouble', () => {
  it('is two touches sharing a pairId and one instant, each carrying the score after both', () => {
    const events = scoreDouble(fresh(), { clock, now: 1234, newId: ids() });
    expect(events.map(e => e.payload.scoredBy)).toEqual(['A', 'B']);
    expect(new Set(events.map(e => e.payload.pairId)).size).toBe(1);
    expect(events.every(e => e.at === 1234)).toBe(true);
    expect(events.map(e => e.payload.scoreAfter)).toEqual([{ A: 1, B: 1 }, { A: 1, B: 1 }]);
    // Distinct touch ids — each half is separately addressable.
    expect(new Set(events.map(e => e.payload.touchId)).size).toBe(2);
    expect(run(fresh(), events).bout.scoreAfter).toEqual({ A: 1, B: 1 });
  });
});

describe('issueCard', () => {
  it('a yellow is one event and moves no score', () => {
    const events = issueCard(fresh(), { against: 'A', cardType: 'yellow', clock });
    expect(events.map(e => e.type)).toEqual([CARD_ISSUED]);
    const agg = run(fresh(), events);
    expect(agg.bout.cardCounts.A.yellow).toBe(1);
    expect(agg.bout.scoreAfter).toEqual({ A: 0, B: 0 });
  });

  it('a red also awards the opponent a real touch, linked by card id', () => {
    const events = issueCard(fresh(), { against: 'A', cardType: 'red', clock, newId: ids() });
    expect(events.map(e => e.type)).toEqual([CARD_ISSUED, TOUCH_SCORED]);
    const [card, point] = events;
    expect(point.payload).toMatchObject({ scoredBy: 'B', awardedBy: 'red-card', awardedByCardId: card.payload.cardId });
    expect(run(fresh(), events).bout.scoreAfter).toEqual({ A: 0, B: 1 });
  });

  it('writes nothing for a missing side or card type', () => {
    expect(issueCard(fresh(), { against: 'X', cardType: 'red' })).toEqual([]);
    expect(issueCard(fresh(), { against: 'A' })).toEqual([]);
  });
});

describe('withdrawCard', () => {
  it('withdraws a red and voids exactly the point that card awarded', () => {
    // Two reds against A: withdrawing the FIRST must strike the first card's
    // point, not "the most recent red-card point" — the bug this replaced.
    let agg = fresh();
    agg = run(agg, issueCard(agg, { against: 'A', cardType: 'red' }));
    agg = run(agg, issueCard(agg, { against: 'A', cardType: 'red' }));
    const firstCard = agg.officiating.find(e => e.kind === 'card');
    const firstPoint = agg.touches.find(t => t.awardedByCardId === firstCard.cardId);

    const events = withdrawCard(agg, { cardId: firstCard.cardId, clock });
    expect(events.map(e => e.type)).toEqual([CARD_REVOKED, TOUCH_VOIDED]);
    expect(events[1].payload).toMatchObject({ targetEventId: firstPoint.eventId, reason: REASON_CARD_WITHDRAWN });

    agg = run(agg, events);
    expect(agg.bout.scoreAfter).toEqual({ A: 0, B: 1 });
    expect(agg.bout.cardCounts.A.red).toBe(1);
  });

  it('withdraws a yellow with no touch to void', () => {
    let agg = fresh();
    agg = run(agg, issueCard(agg, { against: 'B', cardType: 'yellow' }));
    const { cardId } = agg.officiating[0];
    expect(withdrawCard(agg, { cardId }).map(e => e.type)).toEqual([CARD_REVOKED]);
  });

  it('writes nothing for an unknown or already-withdrawn card', () => {
    let agg = fresh();
    agg = run(agg, issueCard(agg, { against: 'B', cardType: 'yellow' }));
    const { cardId } = agg.officiating[0];
    expect(withdrawCard(agg, { cardId: 'nope' })).toEqual([]);
    agg = run(agg, withdrawCard(agg, { cardId }));
    expect(withdrawCard(agg, { cardId })).toEqual([]);
  });
});

describe('voidTouches', () => {
  it('voids both halves of a double together', () => {
    let agg = fresh();
    agg = run(agg, scoreDouble(agg, {}));
    const events = voidTouches(agg, { eventIds: agg.touches.map(t => t.eventId) });
    expect(events).toHaveLength(2);
    expect(events.every(e => e.payload.reason === REASON_CORRECTION)).toBe(true);
    expect(run(agg, events).bout.scoreAfter).toEqual({ A: 0, B: 0 });
  });

  it('skips touches already voided and ids it does not know', () => {
    let agg = fresh();
    agg = run(agg, scoreTouch(agg, { side: 'A' }));
    const { eventId } = agg.touches[0];
    agg = run(agg, voidTouches(agg, { eventIds: [eventId] }));
    expect(voidTouches(agg, { eventIds: [eventId, 'unknown'] })).toEqual([]);
  });
});

describe('completeBout and updateClock', () => {
  it('complete marks the bout and nothing else', () => {
    const agg = run(fresh(), completeBout(fresh()));
    expect(agg.bout.status).toBe('complete');
  });

  it('clock transitions round the remaining time to whole seconds', () => {
    const [event] = updateClock(fresh(), { period: 2, remainingSeconds: 61.6, running: 1 });
    expect(event.payload).toEqual({ boutId: 'b1', period: 2, remainingSeconds: 62, running: true });
  });

  it('both write nothing without a bout', () => {
    expect(completeBout({})).toEqual([]);
    expect(updateClock(undefined, { period: 1, remainingSeconds: 1, running: false })).toEqual([]);
  });
});

describe('undo: reinstateTouches and reinstateCard', () => {
  it('a voided touch counts again, and every score after it is recomputed', () => {
    let agg = fresh();
    agg = run(agg, scoreTouch(agg, { side: 'A' }));
    agg = run(agg, scoreTouch(agg, { side: 'B' }));
    const first = agg.touches[0].eventId;
    agg = run(agg, voidTouches(agg, { eventIds: [first] }));
    expect(agg.bout.scoreAfter).toEqual({ A: 0, B: 1 });

    agg = run(agg, reinstateTouches(agg, { eventIds: [first] }));
    expect(agg.bout.scoreAfter).toEqual({ A: 1, B: 1 });
    expect(agg.touches[0].voided).toBe(false);
    expect(agg.touches[0]).not.toHaveProperty('voidReason');
    expect(agg.touches.map(t => t.scoreAfter)).toEqual([{ A: 1, B: 0 }, { A: 1, B: 1 }]);
  });

  it('reinstating a touch that is not voided writes nothing', () => {
    let agg = fresh();
    agg = run(agg, scoreTouch(agg, { side: 'A' }));
    expect(reinstateTouches(agg, { eventIds: [agg.touches[0].eventId] })).toEqual([]);
  });

  it('a withdrawn red comes back with its point', () => {
    let agg = fresh();
    agg = run(agg, issueCard(agg, { against: 'A', cardType: 'red' }));
    const { cardId } = agg.officiating[0];
    agg = run(agg, withdrawCard(agg, { cardId }));
    expect(agg.bout.scoreAfter).toEqual({ A: 0, B: 0 });

    const events = reinstateCard(agg, { cardId });
    expect(events.map(e => e.type)).toEqual(['card:reinstated', 'touch:reinstated']);
    agg = run(agg, events);
    expect(agg.bout.scoreAfter).toEqual({ A: 0, B: 1 });
    expect(agg.bout.cardCounts.A.red).toBe(1);
  });

  it('a card can be withdrawn, reinstated and withdrawn again', () => {
    let agg = fresh();
    agg = run(agg, issueCard(agg, { against: 'B', cardType: 'yellow' }));
    const { cardId } = agg.officiating[0];
    agg = run(agg, withdrawCard(agg, { cardId }));
    agg = run(agg, reinstateCard(agg, { cardId }));
    expect(agg.bout.cardCounts.B.yellow).toBe(1);
    expect(reinstateCard(agg, { cardId })).toEqual([]);

    agg = run(agg, withdrawCard(agg, { cardId }));
    expect(agg.bout.cardCounts.B.yellow).toBe(0);
  });
});
