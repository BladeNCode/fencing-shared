// @vitest-environment happy-dom
// <bout-capture> with no store at all — the property that makes it hostable by
// any of the fencing apps. Its behaviour against a real store and event log is
// covered end to end in each app (Point Capture: tests/unit/capture-page.test.js);
// this pins the contract itself: data in through properties, events out.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './bout-capture.js';
import { _resetToast } from 'socle/modules/toast/toast.js';

HTMLElement.prototype.setPointerCapture = () => {};
HTMLElement.prototype.releasePointerCapture = () => {};

const bout = (over = {}) => ({
  id: 'b1', weapon: 'epee', status: 'in-progress',
  format: { targetScore: 5, periodLengthSeconds: 180, periodCount: 3 },
  scoreAfter: { A: 0, B: 0 },
  cardCounts: { A: { yellow: 0, red: 0, black: 0 }, B: { yellow: 0, red: 0, black: 0 } },
  ...over,
});

async function hold(target) {
  vi.useFakeTimers();
  target.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, composed: true }));
  vi.advanceTimersByTime(600);
  vi.useRealTimers();
  target.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
}

describe('bout-capture', () => {
  let el;
  let emitted;
  const sr = () => el.shadowRoot;

  beforeEach(() => {
    el = document.createElement('bout-capture');
    emitted = [];
    el.addEventListener('bout-events', e => emitted.push(...e.detail.events));
    // Properties before connection, as a host may well set them.
    el.bout = bout();
    el.touches = [];
    el.officiating = [];
    el.soundPrefs = { enabled: false, volume: 0, warnAt: [] };
    document.body.appendChild(el);
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
    _resetToast();
  });

  it('renders the bout it is given, applied once connected', () => {
    expect(sr().querySelector('#tap-a').getAttribute('score')).toBe('0');
    expect(sr().querySelector('#double-btn').hidden).toBe(false);
    expect(sr().querySelector('#match-timer').getAttribute('meta')).toBe('Épée');
  });

  it('follows later updates to the bout', () => {
    el.bout = bout({ weapon: 'foil', scoreAfter: { A: 3, B: 1 } });
    expect(sr().querySelector('#tap-a').getAttribute('score')).toBe('3');
    expect(sr().querySelector('#double-btn').hidden).toBe(true);
  });

  it('scoring emits the touch to write, with no store involved', async () => {
    await hold(sr().querySelector('#tap-b'));
    const touch = emitted.find(e => e.type === 'touch:scored');
    expect(touch.payload).toMatchObject({ boutId: 'b1', scoredBy: 'B', scoreAfter: { A: 0, B: 1 } });
  });

  it('a double emits two touches sharing one pairId and one instant', async () => {
    await hold(sr().querySelector('#double-btn'));
    const touches = emitted.filter(e => e.type === 'touch:scored');
    expect(touches).toHaveLength(2);
    expect(touches[0].payload.pairId).toBe(touches[1].payload.pairId);
    expect(touches[0].at).toBe(touches[1].at);
  });

  it('back asks the host to leave, and writes nothing', () => {
    const exit = vi.fn();
    el.addEventListener('capture-exit', exit);
    sr().querySelector('#back-btn').click();
    expect(exit).toHaveBeenCalledOnce();
    expect(emitted).toEqual([]);
  });

  it('restores the clock once, ignoring later values that are its own echoes', () => {
    const timer = sr().querySelector('#match-timer');
    el.clock = { period: 2, remainingSeconds: 90, running: false, at: Date.now() };
    expect(timer.currentPeriod).toBe(2);
    expect(timer.remainingSeconds).toBe(90);

    el.clock = { period: 1, remainingSeconds: 10, running: false, at: Date.now() };
    expect(timer.currentPeriod).toBe(2);
    expect(timer.remainingSeconds).toBe(90);
  });

  it('a clock that arrives before the bout is still the one restored, and only it', () => {
    // A host can deliver the saved clock before the bout (a brand-new bout's
    // creation landing after the screen opened). The first value is the
    // snapshot; a later one — this screen's own echo — must never restore.
    document.body.innerHTML = '';
    el = document.createElement('bout-capture');
    document.body.appendChild(el);
    el.clock = undefined;          // nothing saved yet
    el.bout = bout();
    const timer = sr().querySelector('#match-timer');
    timer.start();
    el.clock = { period: 1, remainingSeconds: 180, running: true, at: Date.now() };
    expect(timer.running).toBe(true);
  });

  it('a correction is written at once, and Undo writes its reversal', async () => {
    el.touches = [{ eventId: 'e1', id: 't1', scoredBy: 'A', valid: true, voided: false, occurredAt: 1, scoreAfter: { A: 1, B: 0 } }];
    const log = sr().querySelector('bout-log');
    expect(log.touches).toHaveLength(1);

    log.dispatchEvent(new CustomEvent('log-correct', { detail: { kind: 'touch', eventIds: ['e1'] } }));
    expect(emitted.map(e => e.type)).toEqual(['touch:voided']);
    expect(emitted[0].payload).toMatchObject({ targetEventId: 'e1', reason: 'correction' });

    // The host folds the void back in, as a store would.
    el.touches = [{ ...el.touches[0], voided: true }];
    await vi.waitFor(() => expect(document.querySelector('.socle-toast-btn')).toBeTruthy());
    document.querySelector('.socle-toast-btn').click();
    expect(emitted.map(e => e.type)).toEqual(['touch:voided', 'touch:reinstated']);
    expect(emitted[1].payload).toMatchObject({ targetEventId: 'e1', reason: 'undo' });
  });

  it('voiding the point that lit a side puts its mark out, and reinstating relights it', async () => {
    const tapB = sr().querySelector('#tap-b');
    await hold(tapB);
    expect(tapB.hasAttribute('pending')).toBe(true); // before the host echoes it

    const { payload } = emitted.find(e => e.type === 'touch:scored');
    const scored = { eventId: 'e1', id: payload.touchId, ...payload, voided: false };
    el.touches = [scored];
    expect(tapB.hasAttribute('pending')).toBe(true);

    el.touches = [{ ...scored, voided: true }];
    expect(tapB.hasAttribute('pending')).toBe(false);
    expect(tapB.hasAttribute('pending-source')).toBe(false);

    el.touches = [scored];
    expect(tapB.getAttribute('pending-source')).toBe('touch');
  });

  it('voiding a double puts out the marks on both sides', async () => {
    await hold(sr().querySelector('#double-btn'));
    const [a, b] = emitted.filter(e => e.type === 'touch:scored').map((e, i) =>
      ({ eventId: `e${i}`, id: e.payload.touchId, ...e.payload, voided: false }));
    el.touches = [a, b];
    expect(sr().querySelector('#tap-a').hasAttribute('pending')).toBe(true);
    expect(sr().querySelector('#tap-b').hasAttribute('pending')).toBe(true);

    el.touches = [{ ...a, voided: true }, { ...b, voided: true }];
    expect(sr().querySelector('#tap-a').hasAttribute('pending')).toBe(false);
    expect(sr().querySelector('#tap-b').hasAttribute('pending')).toBe(false);
  });

  it('restarting the clock puts every mark out, and a later void cannot relight one', async () => {
    const tapA = sr().querySelector('#tap-a');
    await hold(tapA);
    sr().querySelector('#card-picker').dispatchEvent(new CustomEvent('card-apply', { detail: { side: 'B', cardType: 'yellow' } }));
    expect(tapA.hasAttribute('pending')).toBe(true);
    expect(sr().querySelector('#rack-b').getAttribute('card-pending')).toBe('yellow');

    sr().querySelector('#match-timer').start();
    expect(tapA.hasAttribute('pending')).toBe(false);
    expect(sr().querySelector('#rack-b').hasAttribute('card-pending')).toBe(false);

    // A reinstatement after the restart belongs to no halt.
    const { payload } = emitted.find(e => e.type === 'touch:scored');
    el.touches = [{ eventId: 'e1', id: payload.touchId, ...payload, voided: false }];
    expect(tapA.hasAttribute('pending')).toBe(false);
  });

  it('withdrawing a red puts out its rack mark and its point\'s mark', async () => {
    sr().querySelector('#card-picker').dispatchEvent(new CustomEvent('card-apply', { detail: { side: 'A', cardType: 'red' } }));
    const card = emitted.find(e => e.type === 'card:issued').payload;
    const point = emitted.find(e => e.type === 'touch:scored').payload;
    const rackA = sr().querySelector('#rack-a');
    const tapB = sr().querySelector('#tap-b');
    expect(rackA.getAttribute('card-pending')).toBe('red');
    expect(tapB.getAttribute('pending-source')).toBe('card');

    el.touches = [{ eventId: 'e2', id: point.touchId, ...point, voided: true }];
    el.officiating = [
      { eventId: 'e1', id: card.cardId, kind: 'card', ...card },
      { eventId: 'e3', id: 'e3', kind: 'card-revoked', ...card, targetCardId: card.cardId },
    ];
    expect(rackA.hasAttribute('card-pending')).toBe(false);
    expect(tapB.hasAttribute('pending')).toBe(false);
  });

  it('passes sound changes on to the host and onto the clock', () => {
    const changes = [];
    el.addEventListener('sound-prefs-change', e => changes.push(e.detail.prefs));
    const settings = sr().querySelector('clock-sound-settings');
    const toggle = settings.shadowRoot.querySelector('#sound-enabled');
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));

    expect(changes).toHaveLength(1);
    expect(changes[0].enabled).toBe(true);
    expect(sr().querySelector('#match-timer').soundEnabled).toBe(true);
  });
});
