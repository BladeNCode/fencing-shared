// @vitest-environment happy-dom
// <bout-log> as a component: data in, one intent out. What each row SAYS is
// pinned by bout-log-entries.test.js; this pins which rows can be corrected
// and what tapping a row's action reports.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './bout-log.js';

HTMLElement.prototype.setPointerCapture = () => {};
HTMLElement.prototype.releasePointerCapture = () => {};

// The reveal itself is swipe-row's (tested in Socle); this taps the action
// behind it, which is what a referee does once it is revealed.
const tapAction = row => row.querySelector('.log-action').click();
const touch = over => ({ eventId: 'e1', id: 't1', scoredBy: 'A', valid: true, voided: false, occurredAt: 1, scoreAfter: { A: 1, B: 0 }, ...over });

describe('bout-log', () => {
  let el;
  let asked;
  const rows = () => [...el.shadowRoot.querySelectorAll('.log-row')];

  beforeEach(() => {
    el = document.createElement('bout-log');
    asked = [];
    el.addEventListener('log-correct', e => asked.push(e.detail));
    document.body.appendChild(el);
  });

  afterEach(() => { document.body.innerHTML = ''; });

  it('says there is nothing yet, then how to correct once there is', () => {
    expect(el.shadowRoot.querySelector('#log-hint').textContent).toBe('Nothing logged yet.');
    el.touches = [touch()];
    expect(el.shadowRoot.querySelector('#log-hint').textContent).toBe('Swipe a row to void a touch or withdraw a card.');
  });

  it('a touch\'s action names its event', () => {
    el.touches = [touch()];
    tapAction(rows()[0]);
    expect(asked).toEqual([{ kind: 'touch', eventIds: ['e1'] }]);
  });

  it('a double\'s action names both halves', () => {
    el.touches = [
      touch({ eventId: 'e1', pairId: 'p', scoreAfter: { A: 1, B: 1 } }),
      touch({ eventId: 'e2', pairId: 'p', scoredBy: 'B', scoreAfter: { A: 1, B: 1 } }),
    ];
    tapAction(rows()[0]);
    expect(asked).toEqual([{ kind: 'double', eventIds: ['e1', 'e2'] }]);
  });

  it('a card\'s action names the card', () => {
    el.officiating = [{ kind: 'card', eventId: 'c', cardId: 'card-1', against: 'B', cardType: 'yellow', occurredAt: 1 }];
    tapAction(rows()[0]);
    expect(asked).toEqual([{ kind: 'card', cardId: 'card-1' }]);
  });

  it('only a row that can still be corrected is swipeable', () => {
    // A voided touch, a withdrawn card and a timeout have nothing behind
    // them: plain rows, so there is no empty reveal to find.
    el.touches = [touch({ eventId: 'live' }), touch({ eventId: 'gone', voided: true, occurredAt: 2 })];
    el.officiating = [
      { kind: 'timeout', eventId: 'x', calledBy: 'A', occurredAt: 3 },
      { kind: 'card', eventId: 'c', cardId: 'k', against: 'B', cardType: 'yellow', occurredAt: 4 },
      { kind: 'card-revoked', eventId: 'r', targetCardId: 'k', against: 'B', cardType: 'yellow', occurredAt: 5 },
    ];
    const swipeable = [...el.shadowRoot.querySelectorAll('swipe-row.log-row')].map(r => r.dataset.eventId);
    expect(swipeable).toEqual(['live']);
    expect(el.shadowRoot.querySelectorAll('.log-row')).toHaveLength(4);
  });

  it('a card withdrawn and then reinstated is correctable again', () => {
    el.officiating = [
      { kind: 'card', eventId: 'c', cardId: 'k', against: 'B', cardType: 'yellow', occurredAt: 1 },
      { kind: 'card-revoked', eventId: 'r', targetCardId: 'k', occurredAt: 2 },
      { kind: 'card-reinstated', eventId: 'u', targetCardId: 'k', occurredAt: 3 },
    ];
    expect(rows()).toHaveLength(1);
    expect(rows()[0].tagName).toBe('SWIPE-ROW');
    expect(rows()[0].classList.contains('voided')).toBe(false);
  });
});
