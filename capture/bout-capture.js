import { AppElement } from 'socle/core/app-element.js';
import { t } from 'socle/core/strings.js';
import { toast } from 'socle/modules/toast/toast.js';
import { withUndo } from 'socle/modules/toast/undo.js';
import 'socle/modules/modal-dialog/modal-dialog.js';
import { captureStyles } from './bout-capture.styles.js';
import { escapeHtml, sideLabel, cardInline, CARD_TYPES } from './format.js';
import { buzz, BUZZ_CLOCK, BUZZ_SCORE } from './haptics.js';
import {
  scoreTouch, scoreDouble, issueCard, withdrawCard, voidTouches, completeBout, updateClock,
  reinstateTouches, reinstateCard,
} from '../schema/commands.js';
import { isCardWithdrawn } from '../schema/bout.js';
import './touch-target.js';
import './match-timer.js';
import './card-rack.js';
import './card-picker.js';
import './bout-log.js';
import './clock-sound-settings.js';

// Shared across the bladencode fencing apps: the screen a bout is captured on.
//
// Three zones and nothing else: fencer A, fencer B, and the clock. Scoped to
// the referee persona for now — a touch is a touch, with no action type,
// piste/body location or off-target call. Those fields exist in the schema;
// this screen simply doesn't ask for them yet, because mid-bout a referee has
// no hands free for a detail sheet. Timeouts and priority are likewise
// deferred: the events and fold cases remain, only the controls are absent.
//
// Gesture contract, chosen around the real failure mode (referees forget to
// stop the clock, so stopping it must be the cheapest thing on screen):
//   tap the clock      → start / halt
//   tap anywhere else  → halt (never start, never score)
//   hold a half        → that fencer scores, clock halts
//   swipe a log row    → reveal its action; tap it to void that touch or
//                        withdraw that card, with Undo in the toast
//
// UI TIER. No store, no router, no storage. The host app reads its own state,
// hands this one bout's slices in, and writes whatever comes out — which is
// what lets a competition app, whose bouts live under pools and whose log may
// travel to a hub, host the same screen as Point Capture.
//
// PUBLIC INTERFACE
//   properties
//     bout          the fold's bout (id, weapon, format, scoreAfter, cardCounts)
//     touches       the fold's touches for this bout
//     officiating   the fold's officiating entries for this bout
//     clock         the last persisted clock ({ period, remainingSeconds,
//                   running, at }) — read ONCE, on arrival, to resume where the
//                   bout was left. Later values are this screen's own echoes.
//     soundPrefs    { enabled, volume, warnAt } for this device
//     warnMarks     the seconds-remaining marks the settings offer
//   events (all bubbles + composed)
//     bout-events         { events: [{ type, payload, at? }] } — one act.
//                         Dispatch in order, awaiting each, and keep the
//                         batch contiguous. Built by schema/commands.js.
//     sound-prefs-change  { prefs } — store it and set soundPrefs back
//     capture-exit        the referee is leaving (back, or bout ended)
// How long a running clock may have been gone and still come back running —
// see _restoreClock. Long enough for a reload or a crash and reopen; short
// enough that anything longer reads as the referee having stepped away.
const RESUME_WINDOW_SECONDS = 30;

class BoutCapture extends AppElement {
  template() {
    return `
      <style>${captureStyles}</style>

      <main>
        <div class="field">
          <touch-target id="tap-a" side="A"></touch-target>
          <touch-target id="tap-b" side="B"></touch-target>

          <button type="button" class="chip" id="back-btn" aria-label="${escapeHtml(t('capture.back'))}">
            <svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>
          </button>
          <button type="button" class="chip dots" id="officiating-btn" aria-label="${escapeHtml(t('capture.actions'))}">
            <svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
          </button>

          <card-rack class="rack" id="rack-a" side="A"></card-rack>
          <card-rack class="rack" id="rack-b" side="B"></card-rack>

          <touch-target id="double-btn" compact side="BOTH" label="${escapeHtml(t('capture.double'))}" hidden></touch-target>
        </div>

        <section class="deck" id="deck">
          <button type="button" class="handle" id="deck-handle" aria-expanded="false" aria-controls="log-pane" aria-label="${escapeHtml(t('capture.log.show'))}">
            <svg viewBox="0 0 40 10" aria-hidden="true"><path d="M3 7l17-4 17 4"/></svg>
          </button>
          <match-timer id="match-timer">
            <button type="button" slot="action" id="complete-icon-btn" aria-label="${escapeHtml(t('capture.end-bout'))}" hidden>
              <svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>
            </button>
            <button type="button" slot="action-start" class="period-btn" id="next-period-btn" aria-label="${escapeHtml(t('capture.next-period'))}" hidden>
              <svg viewBox="0 0 24 24"><path d="M7 5l9 7-9 7z" fill="currentColor" stroke="none"/><rect x="17" y="5" width="2.5" height="14" rx="1" fill="currentColor" stroke="none"/></svg>
            </button>
            <button type="button" slot="action-start" class="period-btn" id="prev-period-btn" aria-label="${escapeHtml(t('capture.prev-period'))}" hidden>
              <svg viewBox="0 0 24 24"><path d="M3.5 9.5h6v-6" /><path d="M4.2 9.1a8 8 0 1 1 .6 6.1" /></svg>
            </button>
          </match-timer>
          <div class="log-wrap">
            <div class="log-pane" id="log-pane">
              <bout-log id="bout-log"></bout-log>
              <button type="button" class="deck-action" id="complete-btn">${escapeHtml(t('capture.end-bout'))}</button>
            </div>
          </div>
        </section>
      </main>

      <card-picker id="card-picker"></card-picker>

      <modal-dialog id="officiating-modal" aria-label="${escapeHtml(t('capture.actions'))}">
        <h3>${escapeHtml(t('capture.sound.title'))}</h3>
        <clock-sound-settings id="sound-settings"></clock-sound-settings>
        <button slot="footer" class="primary" id="officiating-close-btn">${escapeHtml(t('capture.sound.close'))}</button>
      </modal-dialog>

      <modal-dialog id="complete-confirm-modal" aria-label="${escapeHtml(t('capture.complete.title'))}">
        <p id="complete-summary">${escapeHtml(t('capture.complete.prompt'))}</p>
        <p class="priority-note">${escapeHtml(t('capture.complete.note'))}</p>
        <button slot="footer" class="secondary" id="complete-cancel-btn">${escapeHtml(t('capture.complete.cancel'))}</button>
        <button slot="footer" class="primary" id="complete-confirm-btn">${escapeHtml(t('capture.complete.confirm'))}</button>
      </modal-dialog>
    `;
  }

  // ── Properties ────────────────────────────────────────────────────────────
  // Any of these may arrive before the element is connected; subscribe()
  // applies whatever is already here.

  get bout() { return this._bout; }
  set bout(value) {
    this._bout = value ?? undefined;
    if (this._ready) this._onBoutChange();
  }

  get touches() { return this._touches ?? []; }
  set touches(value) {
    this._touches = value ?? [];
    if (this._ready) {
      this._log.touches = this._touches;
      this._syncPending();
    }
  }

  get officiating() { return this._officiating ?? []; }
  set officiating(value) {
    this._officiating = value ?? [];
    if (this._ready) {
      this._log.officiating = this._officiating;
      this._syncPending();
    }
  }

  // Only the FIRST value is the saved clock. Every later one is this screen's
  // own clock:updated coming back through the host, and must never be
  // restored — restoring the echo of a start halts the clock it just started.
  // The snapshot is taken on arrival even if the bout has not arrived yet;
  // it is applied once the bout is here (see _restoreClock).
  get clock() { return this._savedClock; }
  set clock(value) {
    if (this._clockArrived) return;
    this._savedClock = value;
    this._clockArrived = true;
    if (this._ready) this._restoreClock();
  }

  get soundPrefs() { return this._soundPrefs; }
  set soundPrefs(value) {
    this._soundPrefs = value;
    if (this._ready) this._applySoundPrefs();
  }

  get warnMarks() { return this._warnMarks; }
  set warnMarks(value) {
    this._warnMarks = value;
    if (this._ready && value) this.shadowRoot.querySelector('#sound-settings').marks = value;
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  subscribe() {
    const sr = this.shadowRoot;
    this._timer = sr.querySelector('#match-timer');
    this._log = sr.querySelector('#bout-log');
    // The acts of the current halt — see _notePendingActs.
    this._pendingActs = [];

    this.listen(sr.querySelector('#back-btn'), 'click', () => this._exit());

    // Scoring: the halves and the DOUBLE pill all emit the same events, so
    // the hold-to-score contract is identical across all three.
    this.listen(sr.querySelector('#tap-a'), 'touch-score', () => this._onScore('A'));
    this.listen(sr.querySelector('#tap-b'), 'touch-score', () => this._onScore('B'));
    this.listen(sr.querySelector('#double-btn'), 'touch-score', () => this._onDouble());

    // The cross-fill flash begun in _onScore holds at full while the
    // referee's finger is still down (touch-target only fires this once
    // it lifts) — see _endCrossFlash for how long they held decides the
    // fade.
    this.listen(sr.querySelector('#tap-a'), 'touch-score-released', e => this._endCrossFlash('A', e.detail.heldMs));
    this.listen(sr.querySelector('#tap-b'), 'touch-score-released', e => this._endCrossFlash('B', e.detail.heldMs));

    // Any tap, anywhere, stops the clock. Only the clock band can start it
    // again — so a stray touch is always safe (it can only halt, never
    // resume or score) while still doing the thing referees most often
    // forget. With the clock already halted there's nothing to stop, so the
    // tap explains how to score instead of feeling dead.
    //
    // Deliberately does NOT open cards: the scoring halves are a huge
    // target and a mis-tap throwing up a full-screen card would be far more
    // disruptive than a toast. Cards open from the rack at the top, which
    // is small and aimed at on purpose.
    const tapToHalt = () => {
      if (this._timer.running) {
        buzz(BUZZ_CLOCK); // match-timer only buzzes its own taps
        this._timer.halt();
      } else {
        toast(t('capture.hold-to-score'), 'info');
      }
    };
    for (const id of ['#tap-a', '#tap-b', '#double-btn']) {
      this.listen(sr.querySelector(id), 'touch-tap', tapToHalt);
    }

    this.listen(this._timer, 'timer-expired', e => this._onTimerExpired(e.detail));
    this.listen(this._timer, 'timer-state', e => this._onTimerState(e.detail.running));

    this.listen(sr.querySelector('#complete-btn'), 'click', this._haltFirst(() => this._openCompleteConfirm()));
    this.listen(sr.querySelector('#complete-icon-btn'), 'click', this._haltFirst(() => this._openCompleteConfirm()));
    this.listen(sr.querySelector('#complete-cancel-btn'), 'click', () => sr.querySelector('#complete-confirm-modal').close());
    this.listen(sr.querySelector('#complete-confirm-btn'), 'click', () => this._completeBout());

    this.listen(this._log, 'log-correct', e => this._correct(e.detail));

    this.listen(sr.querySelector('#rack-a'), 'rack-open', () => this._openCardPicker('A'));
    this.listen(sr.querySelector('#rack-b'), 'rack-open', () => this._openCardPicker('B'));
    this.listen(sr.querySelector('#card-picker'), 'card-apply', e => this._issueCard(e.detail.side, e.detail.cardType));

    this.listen(sr.querySelector('#officiating-btn'), 'click', () => this._openOfficiating());
    this.listen(sr.querySelector('#officiating-close-btn'), 'click', () => sr.querySelector('#officiating-modal').close());
    // The settings sheet's own event carries on out to the host, which owns
    // storage; this only mirrors the change onto the clock straight away.
    this.listen(sr.querySelector('#sound-settings'), 'sound-prefs-change', e => {
      this._soundPrefs = e.detail.prefs;
      this._applySoundPrefs();
    });

    for (const [id, step] of [['#next-period-btn', 'nextPeriod'], ['#prev-period-btn', 'previousPeriod']]) {
      this.listen(sr.querySelector(id), 'click', this._haltFirst(() => {
        this._timer[step]();
        this._syncPeriodButtons();
        this._persistClock(false);
      }));
    }

    this._expanded = false;
    this._attachDeckDrag();
    this._guardLogWhileRunning();

    this._ready = true;
    if (this._warnMarks) sr.querySelector('#sound-settings').marks = this._warnMarks;
    this._applySoundPrefs();
    this._onBoutChange();
    this._log.touches = this.touches;
    this._log.officiating = this.officiating;
    if (this._clockArrived) this._restoreClock();
  }

  unsubscribe() {
    this._ready = false;
    // The toast outlives this screen (it lives on the document), but the
    // events its Undo would emit have no listener once the screen is gone —
    // so an Undo still showing would close as if it had worked and write
    // nothing. Withdraw it instead.
    this._undoToast?.dismiss({ instant: true });
    this._undoToast = null;
  }

  // The aggregate the commands read: the fold's own shape for this bout.
  get _aggregate() {
    return { bout: this._bout, touches: this.touches, officiating: this.officiating };
  }

  // Returns what it emitted, so an act can note the ids it created.
  _emit(events) {
    if (!events.length) return events;
    this.dispatchEvent(new CustomEvent('bout-events', { bubbles: true, composed: true, detail: { events } }));
    return events;
  }

  _exit() {
    this.dispatchEvent(new CustomEvent('capture-exit', { bubbles: true, composed: true }));
  }

  // ── Rendering from data ───────────────────────────────────────────────────

  _onBoutChange() {
    const bout = this._bout;
    if (!bout) return;
    const sr = this.shadowRoot;

    const tapA = sr.querySelector('#tap-a');
    const tapB = sr.querySelector('#tap-b');
    tapA.setAttribute('label', sideLabel(bout, 'A'));
    tapB.setAttribute('label', sideLabel(bout, 'B'));
    tapA.setAttribute('score', String(Number(bout.scoreAfter?.A ?? 0)));
    tapB.setAttribute('score', String(Number(bout.scoreAfter?.B ?? 0)));
    for (const side of ['A', 'B']) {
      const rack = sr.querySelector(`#rack-${side.toLowerCase()}`);
      rack.setAttribute('cards', cardsAttr(bout.cardCounts?.[side]));
      rack.setAttribute('label', sideLabel(bout, side));
    }

    if (bout.format?.periodLengthSeconds) this._timer.setAttribute('period-length', String(bout.format.periodLengthSeconds));
    if (bout.format?.periodCount) this._timer.setAttribute('period-count', String(bout.format.periodCount));
    // The display name, never the stored enum — 'epee' is data.
    this._timer.setAttribute('meta', bout.weapon ? t(`weapon.${bout.weapon}`) : '');
    // One period means the clock never restarts, so a period number adds
    // nothing to a log timestamp.
    this._log.showPeriod = this._timer.periodCount > 1;

    // Double touches only exist in épée — foil and sabre resolve
    // simultaneous hits by right of way, so one side always scores.
    sr.querySelector('#double-btn').hidden = bout.weapon !== 'epee';

    this._syncPeriodButtons();
    this._syncCompleteButton();
    // A saved clock that arrived before the bout is applied now, once the
    // format has set the period length it is restored against.
    this._restoreClock();
  }

  // Advancing sits beside the clock; going back lives in the log deck.
  // Stepping forward is part of running a bout, while stepping back is a
  // correction — rare enough that it shouldn't occupy the live screen.
  // Both are driven off the bout's own period count, never a hardcoded 3.
  _syncPeriodButtons() {
    const sr = this.shadowRoot;
    const multiPeriod = this._timer.periodCount > 1;
    // On the live screen, advancing is only offered once the period has
    // actually run out — that is the only moment a referee legitimately
    // moves on, and an always-present control invites a mis-tap that skips
    // a period mid-bout. With the log open both controls are always there,
    // because that view is for corrections.
    const periodSpent = this._timer.remainingSeconds <= 0;
    sr.querySelector('#next-period-btn').hidden =
      !multiPeriod || !this._timer.canAdvancePeriod || !(this._expanded || periodSpent);
    sr.querySelector('#prev-period-btn').hidden =
      !multiPeriod || !this._timer.canGoBackPeriod || !this._expanded;
  }

  // The bout is *decided*, not over — the referee still has to call it, and
  // may want to void a touch or keep going. So this only offers the action;
  // it never ends anything, and the log stays open if it already is.
  _syncCompleteButton() {
    const target = Number(this._bout?.format?.targetScore) || 0;
    const { A = 0, B = 0 } = this._bout?.scoreAfter ?? {};
    const reached = target > 0 && (A >= target || B >= target);
    this.shadowRoot.querySelector('#complete-icon-btn').hidden = !reached;
  }

  // ── The clock ─────────────────────────────────────────────────────────────

  // Mirrors the clock's state onto every other surface so the running colour
  // floods the whole screen, not just the band. Nothing moves or resizes —
  // only colour carries the mode, because layout stability over 30+
  // transitions in a DE bout matters more than visual novelty.
  //
  // Deliberately does NOT collapse the deck when the clock starts. A
  // referee may well want the clock running while they read back the log,
  // and being thrown out of the log to restart the bout is worse than any
  // tidiness it buys.
  _onTimerState(running) {
    // Resuming play answers the question [pending]/[card-pending] exist to
    // ask — whatever changed during the halt has now been seen and acted
    // on — so clear them before the running state takes over the same
    // elements, rather than leaving a stale amber under the clock's own
    // colour.
    if (running) {
      this._clearPending();
      this._clearCrossFlash();
    }
    const sr = this.shadowRoot;
    this._persistClock(running);
    sr.querySelector('main').toggleAttribute('data-running', running);
    for (const sel of ['#tap-a', '#tap-b', '#double-btn']) {
      sr.querySelector(sel).toggleAttribute('running', running);
    }
  }

  _onTimerExpired({ isFinalPeriod }) {
    this._syncPeriodButtons();
    const { A = 0, B = 0 } = this._bout?.scoreAfter ?? {};
    if (isFinalPeriod && A === B) {
      // KNOWN ISSUE: the priority controls were removed, so this opens the
      // bout-actions sheet, which currently holds only the clock-sound
      // settings. Resolved when priority is rebuilt.
      toast(t('capture.toast.priority'), 'info');
      this._openOfficiating();
    } else if (isFinalPeriod) {
      toast(t('capture.toast.final-over'), 'info');
    } else {
      toast(t('capture.toast.period-end'), 'info');
    }
  }

  // Persisted on transitions only — never per tick.
  _persistClock(running) {
    this._emit(updateClock(this._aggregate, {
      period: this._timer.currentPeriod,
      remainingSeconds: this._timer.remainingSeconds,
      running,
    }));
  }

  // Restore once, on arrival. If the clock was left running, the time that
  // passed is real — the fencers did not stop when the page did — so:
  //
  //   gap up to RESUME_WINDOW_SECONDS (a reload, a crash, an accidental back)
  //       → the time is taken off and the clock comes back RUNNING. Coming
  //         back halted cost the referee the seconds it took to notice. A
  //         tap anywhere still halts it, and the flood makes it unmissable.
  //   longer, up to one period
  //       → the time is taken off and it comes back halted: the referee
  //         clearly stepped away, and resumes deliberately.
  //   longer than a period
  //       → the bout was abandoned rather than refereed; the last known-good
  //         reading is kept, halted, rather than drained to 0:00.
  //
  // Time that ran out during the gap comes back at 0:00, halted.
  //
  // Strictly one-shot, from the snapshot the `clock` setter took. Waits for
  // both the snapshot and the bout, whose format sets the period length the
  // clock is restored against — a host may deliver them in either order (a
  // brand-new bout's creation can land after the screen opens).
  _restoreClock() {
    if (this._clockRestored || !this._clockArrived || !this._bout) return;
    this._clockRestored = true;
    const saved = this._savedClock;
    if (!saved) return;

    let remainingSeconds = saved.remainingSeconds;
    let resume = false;
    if (saved.running && Number.isFinite(saved.at)) {
      const elapsed = (Date.now() - saved.at) / 1000;
      if (elapsed >= 0 && elapsed <= this._timer.periodLengthSeconds) {
        remainingSeconds = Math.max(0, remainingSeconds - elapsed);
        resume = elapsed <= RESUME_WINDOW_SECONDS && remainingSeconds > 0;
      }
    }
    this._timer.restore({ period: saved.period, remainingSeconds });
    this._syncPeriodButtons();
    // Through start(), so the resume is announced like any other: the flood
    // returns on every surface and the running state is persisted again.
    if (resume) this._timer.start();
  }

  // Where on the clock an act happened — the reading the referee saw.
  _clockStamp() {
    return { matchClockSeconds: this._timer.remainingSeconds, period: this._timer.currentPeriod };
  }

  // Period and End Bout do nothing but stop the clock while it runs.
  // Nobody changes period or ends a bout mid-exchange, so treating the
  // press as "halt" costs nothing and removes a whole class of mistake.
  _haltFirst(action) {
    return () => {
      if (this._timer.running) {
        buzz(BUZZ_CLOCK);
        this._timer.halt();
        return;
      }
      action();
    };
  }

  // ── Scoring ───────────────────────────────────────────────────────────────

  // Scoring and halting the clock are one motion — the whole reason the
  // clock owns the cheap gesture is that this coupling removes the step
  // referees were skipping.
  _onScore(side) {
    this._timer.halt();
    this._notePendingActs(this._emit(scoreTouch(this._aggregate, { side, clock: this._clockStamp() })));
    this._beginCrossFlash(side);
  }

  // No cross-fill flash: a double has no single winner's colour to fill the
  // other half with, and both names/scores go amber instead.
  _onDouble() {
    this._timer.halt();
    this._notePendingActs(this._emit(scoreDouble(this._aggregate, { clock: this._clockStamp() })));
  }

  // Cross-fill: the moment one side scores, the OTHER half briefly takes
  // on the scorer's own colour too (via touch-target's #flash layer), so
  // the whole field reads as "a touch just landed" rather than only one
  // half changing. Racks/chips/DOUBLE hide for the same stretch (see
  // main[data-flashing] in the stylesheet). Ramps in and holds at full for
  // as long as the referee's finger stays down; _endCrossFlash decides how
  // it fades.
  _beginCrossFlash(scorerSide) {
    const otherEl = this._half(scorerSide === 'A' ? 'B' : 'A');
    otherEl.style.removeProperty('--flash-fade');
    otherEl.setAttribute('flash-color', scorerSide);
    otherEl.setAttribute('flashing', '');
    this.shadowRoot.querySelector('main').setAttribute('data-flashing', '');
  }

  // `heldMs` is how long the referee's finger stayed down after the score
  // registered. PLANNED_MS is the flash's full hold+fade budget — if they
  // let go before it's spent, the fade uses whatever remains of it, so
  // the flash finishes around the same moment whether the release was
  // quick or lingering. If they outlast the whole budget, the flash is
  // already overdue the instant they lift, so it just cuts out fast.
  _endCrossFlash(scorerSide, heldMs) {
    const PLANNED_MS = 940; // the flash's tuned hold+fade length
    const FAST_FADE_MS = 150;
    const fadeMs = heldMs >= PLANNED_MS ? FAST_FADE_MS : Math.round(PLANNED_MS - heldMs);

    const otherEl = this._half(scorerSide === 'A' ? 'B' : 'A');
    otherEl.style.setProperty('--flash-fade', `${fadeMs}ms`);
    otherEl.removeAttribute('flashing');

    setTimeout(() => {
      otherEl.removeAttribute('flash-color');
      otherEl.style.removeProperty('--flash-fade');
      this.shadowRoot.querySelector('main').removeAttribute('data-flashing');
    }, fadeMs);
  }

  // Defensive: if the clock restarts while a flash is still mid-flight,
  // cut it immediately rather than leaving it to fade under the running
  // state's own colours.
  _clearCrossFlash() {
    for (const side of ['A', 'B']) {
      const el = this._half(side);
      el.removeAttribute('flashing');
      el.removeAttribute('flash-color');
      el.style.removeProperty('--flash-fade');
    }
    this.shadowRoot.querySelector('main').removeAttribute('data-flashing');
  }

  // "Changed since the clock last stopped": a side's name/score goes amber
  // for a touch logged during this halt (a red card's point included), and
  // its rack marks the card just issued, by type. Both clear when the clock
  // restarts.
  //
  // Derived, not set: the acts of this halt are remembered by id, and the
  // marks are recomputed from the live touches and cards. So voiding the
  // point that lit a side — or withdrawing the card — puts the mark out, and
  // Undo lights it again. An id not yet back from the host counts as
  // standing: the write is in flight, not undone.
  //
  // `source` ('touch' or 'card') drives the pending dot's colour, so a
  // referee can tell at a glance *why* this side is pending. The latest
  // still-standing act wins.
  _notePendingActs(events) {
    for (const { type, payload } of events) {
      if (type === 'touch:scored') {
        this._pendingActs.push({
          side: payload.scoredBy, touchId: payload.touchId,
          source: payload.awardedByCardId ? 'card' : 'touch',
        });
      } else if (type === 'card:issued') {
        this._pendingActs.push({ side: payload.against, cardId: payload.cardId, cardType: payload.cardType });
      }
    }
    this._syncPending();
  }

  _clearPending() {
    this._pendingActs = [];
    this._syncPending();
  }

  _syncPending() {
    const standing = act => {
      if (act.cardId) return !isCardWithdrawn(this.officiating, act.cardId);
      const touch = this.touches.find(x => x.touchId === act.touchId);
      return !touch || !touch.voided;
    };
    const live = this._pendingActs.filter(standing);
    for (const side of ['A', 'B']) {
      const touch = live.findLast(a => a.side === side && a.touchId);
      const card = live.findLast(a => a.side === side && a.cardId);
      const el = this._half(side);
      el.toggleAttribute('pending', !!touch);
      if (touch) el.setAttribute('pending-source', touch.source);
      else el.removeAttribute('pending-source');
      const rack = this.shadowRoot.querySelector(`#rack-${side.toLowerCase()}`);
      if (card) rack.setAttribute('card-pending', card.cardType);
      else rack.removeAttribute('card-pending');
    }
  }

  _half(side) {
    return this.shadowRoot.querySelector(`#tap-${side.toLowerCase()}`);
  }

  // ── Cards ─────────────────────────────────────────────────────────────────

  _openCardPicker(side) {
    // A card is always called at halt. Stopping the clock here means the
    // referee doesn't have to remember to do it before reaching for the
    // rack — and leaving it running behind a full-screen picker would be
    // the worst possible failure.
    if (this._timer.running) {
      buzz(BUZZ_CLOCK);
      this._timer.halt();
    }
    const counts = this._bout?.cardCounts?.[side] ?? {};
    // A fencer holds at most one yellow — a second offence is a red — so
    // once it's spent the deck is just red and black, and the picker opens
    // straight onto red rather than on a card that can't be given.
    const options = CARD_TYPES.filter(type => !(type === 'yellow' && (counts.yellow ?? 0) > 0));
    this.shadowRoot.querySelector('#card-picker').open({
      side,
      label: sideLabel(this._bout, side),
      options,
      counts,
    });
  }

  _issueCard(against, cardType) {
    // A red awards a point, so it gets the scoring pulse — the same signal
    // the referee feels scoring one by hand. Other cards get the short
    // pulse: something happened, but nothing reached the board.
    buzz(cardType === 'red' ? BUZZ_SCORE : BUZZ_CLOCK);
    // Deliberately no cross-fill flash, even for a red awarding a point, so
    // that colour stays reserved for a direct scoring gesture.
    this._notePendingActs(this._emit(issueCard(this._aggregate, { against, cardType, clock: this._clockStamp() })));
    toast(t('capture.toast.card', { card: cardInline(cardType), fencer: sideLabel(this._bout, against) }), 'info');
  }

  // ── Corrections ───────────────────────────────────────────────────────────

  // The same pattern as deleting a bout: the act happens at once, and the
  // toast offers to take it back. Undo is a compensating event
  // (touch:reinstated / card:reinstated), never an erasure — the log keeps
  // that the correction was made and then reversed. One act, one undo:
  // withdrawing a red also voids its point, and undoing it brings both back;
  // a double's two halves go together.
  _correct(detail) {
    if (detail.cardId) {
      const card = this.officiating.find(e => e.kind === 'card' && e.cardId === detail.cardId);
      if (!card) return;
      this._undoToast = withUndo({
        getSnapshot: () => null,
        apply: () => this._emit(withdrawCard(this._aggregate, { cardId: detail.cardId, clock: this._clockStamp() })),
        restore: () => this._emit(reinstateCard(this._aggregate, { cardId: detail.cardId })),
        message: t('capture.toast.card-revoked', {
          card: cardInline(card.cardType), fencer: sideLabel(this._bout, card.against),
        }),
        undoLabel: t('capture.undo'),
      });
      return;
    }

    const { eventIds } = detail;
    const touch = this.touches.find(x => x.eventId === eventIds[0]);
    this._undoToast = withUndo({
      getSnapshot: () => null,
      apply: () => this._emit(voidTouches(this._aggregate, { eventIds })),
      restore: () => this._emit(reinstateTouches(this._aggregate, { eventIds })),
      message: detail.kind === 'double'
        ? t('capture.toast.double-voided')
        : t('capture.toast.touch-voided', { fencer: sideLabel(this._bout, touch?.scoredBy) }),
      undoLabel: t('capture.undo'),
    });
  }

  // ── Ending ────────────────────────────────────────────────────────────────

  _openCompleteConfirm() {
    const { A = 0, B = 0 } = this._bout?.scoreAfter ?? {};
    this.shadowRoot.querySelector('#complete-summary').textContent =
      t('capture.complete.at', {
        a: sideLabel(this._bout, 'A'), scoreA: A, scoreB: B, b: sideLabel(this._bout, 'B'),
      });
    this.shadowRoot.querySelector('#complete-confirm-modal').show();
  }

  _completeBout() {
    this._timer.halt();
    this._emit(completeBout(this._aggregate));
    this.shadowRoot.querySelector('#complete-confirm-modal').close();
    toast(t('capture.toast.complete'), 'success');
    this._exit();
  }

  _openOfficiating() {
    this.shadowRoot.querySelector('#officiating-modal').show();
  }

  // ── Sound ─────────────────────────────────────────────────────────────────

  _applySoundPrefs() {
    const prefs = this._soundPrefs;
    if (!prefs) return;
    this._timer.soundEnabled = prefs.enabled;
    this._timer.soundVolume = prefs.volume;
    this._timer.warnAt = prefs.warnAt;
    this.shadowRoot.querySelector('#sound-settings').prefs = prefs;
  }

  // ── The deck ──────────────────────────────────────────────────────────────

  // Vertical drag on the deck, hand-rolled because the Gestures module's
  // swipe is horizontal-only (a vertical move cancels the gesture outright)
  // and it reports a fired-and-forgotten direction rather than a live
  // offset. Tap on the clock survives this: any movement past its tap
  // threshold cancels it, so a drag never also toggles the clock.
  _attachDeckDrag() {
    const sr = this.shadowRoot;
    const deck = sr.querySelector('#deck');
    const DRAG_THRESHOLD = 36; // px before a drag counts as a decision

    let startY = null;

    // The chevron is the visible affordance and toggles on its own.
    this.listen(sr.querySelector('#deck-handle'), 'click', () => this._setExpanded(!this._expanded));

    // Dragging works anywhere on the deck except inside the log, which
    // needs its own vertical scrolling. Because only movement past the
    // threshold counts, a plain tap still reaches whatever is underneath —
    // the clock digits, the period buttons, the End Bout control.
    this.listen(deck, 'pointerdown', e => {
      if (e.target.closest('#log-pane')) return;
      startY = e.clientY;
    });

    this.listen(deck, 'pointerup', e => {
      if (startY === null) return;
      const dy = e.clientY - startY;
      startY = null;
      if (Math.abs(dy) < DRAG_THRESHOLD) return; // a tap — leave it alone
      this._setExpanded(dy < 0);                 // up opens, down closes
    });

    this.listen(deck, 'pointercancel', () => { startY = null; });
  }

  // With the clock running the log is readable but not operable: a press
  // anywhere in it stops the clock and goes no further.
  //
  // Scrolling is exempt. Reading back earlier touches is exactly what the
  // log is for, so a drag must not be mistaken for a press — the decision
  // is deferred to pointerup and made on distance moved. Scrolling itself
  // is never impeded: this stops propagation (so rows and buttons beneath
  // don't act) but never calls preventDefault, and the browser scrolls on
  // touch-action, not on JS listeners. Capture-phase listeners here stop
  // events before they reach <bout-log>'s own rows, across its shadow root.
  _guardLogWhileRunning() {
    const pane = this.shadowRoot.querySelector('#log-pane');
    const TAP_SLOP = 8; // px of movement still counted as a press

    let start = null;
    let swallowClick = false;

    this.listen(pane, 'pointerdown', e => {
      swallowClick = this._timer.running;
      if (!this._timer.running) return;
      start = { x: e.clientX, y: e.clientY };
      e.stopPropagation();
    }, true);

    this.listen(pane, 'pointerup', e => {
      if (!start) return;
      const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      start = null;
      e.stopPropagation();
      if (moved > TAP_SLOP) return; // a scroll — leave the clock alone
      buzz(BUZZ_CLOCK);
      this._timer.halt();
    }, true);

    this.listen(pane, 'pointercancel', () => { start = null; }, true);

    // The clock is already stopped by the time this fires, so it can't ask
    // the timer — the flag records that this gesture was intercepted.
    this.listen(pane, 'click', e => {
      if (!swallowClick) return;
      swallowClick = false;
      e.stopPropagation();
    }, true);
  }

  _setExpanded(expanded) {
    this._expanded = expanded;
    const sr = this.shadowRoot;
    sr.querySelector('main').toggleAttribute('data-expanded', expanded);
    // "DOUBLE" is too long for the compressed strip; the gesture is
    // unchanged, only the label.
    sr.querySelector('#double-btn').setAttribute('label', t(expanded ? 'capture.double.short' : 'capture.double'));
    this._syncPeriodButtons();
    const handle = sr.querySelector('#deck-handle');
    handle.setAttribute('aria-expanded', String(expanded));
    handle.setAttribute('aria-label', t(expanded ? 'capture.log.hide' : 'capture.log.show'));
  }
}

// card-rack's `cards` attribute: counts as "yellow,red,black".
function cardsAttr(counts) {
  const c = counts ?? {};
  return CARD_TYPES.map(type => c[type] ?? 0).join(',');
}

customElements.define('bout-capture', BoutCapture);
