// <bout-capture>'s stylesheet. A plain string interpolated into template(),
// so the markup there is not buried under four screens of CSS. Kept a string
// rather than a constructable sheet: adopting it would change the cascade
// order relative to Socle's base sheet (the trap documented in touch-target).
//
// Every colour here is fixed, like the palette it extends: this screen looks
// the same in every app and in either theme. The few translucent inks are
// named once on :host rather than repeated as literals.
import { paletteDeclarations } from './palette.js';

export const captureStyles = `
        :host {
          ${paletteDeclarations}
          --capture-seam:         rgba(255, 255, 255, 0.22);
          --capture-seam-running: rgba(255, 255, 255, 0.07);
          --capture-chip-fill:    rgba(0, 0, 0, 0.3);
          --capture-chip-ring:    rgba(255, 255, 255, 0.45);
          --capture-deck-ring:    rgba(255, 255, 255, 0.35);
          --capture-handle-ink:   rgba(255, 255, 255, 0.45);
          display: block;
        }
        main {
          display: flex;
          flex-direction: column;
          block-size: 100dvh;
        }
        .field {
          flex: 1;
          min-block-size: 0;
          display: grid;
          grid-template-columns: 1fr 1fr;
          position: relative;
        }
        .field::after {
          content: '';
          position: absolute;
          inset-block: 0;
          inset-inline-start: 50%;
          inline-size: 2px;
          background: var(--capture-seam);
          transform: translateX(-1px);
          pointer-events: none;
          z-index: 2;
        }
        /* While the clock runs, both halves are one colour — a bright seam
           would contradict that, so it fades to a hairline rather than
           disappearing (removing it would be a layout change). */
        main[data-running] .field::after { background: var(--capture-seam-running); }
        @media (prefers-reduced-motion: no-preference) {
          .field::after { transition: background 300ms cubic-bezier(0.05, 0.7, 0.1, 1), opacity 150ms linear; }
        }

        /* While a score's cross-fill flash is up (see touch-target's
           #flash and bout-capture's _beginCrossFlash), these decorations
           aren't part of what the moment needs to show — both fencers'
           scores and the scorer's name already carry it, on the halves
           themselves. Instant, not a fade: the background and text cuts
           the flash drives are both instant (see touch-target), and a
           150ms fade here used to lag visibly behind them once those
           stopped easing — same reasoning as the rest of this flash's
           entry. Reappearing isn't overridden here, so it still eases at
           each element's own normal pace once the flash ends — nothing
           else changes abruptly at that moment for it to lag behind. */
        main[data-flashing] .chip,
        main[data-flashing] .rack,
        main[data-flashing] #double-btn,
        main[data-flashing] .field::after {
          opacity: 0;
          transition: none;
        }
        @media (prefers-reduced-motion: no-preference) {
          /* Reappear pace only — the rule above already overrides this to
             instant while [data-flashing] is set. .rack and .field::after
             already have their own opacity transitions elsewhere (the
             running-state dim, and the background/opacity rule just
             above); .chip and #double-btn had none until now, so without
             this they'd reappear with the same snap they now disappear
             with instead of a fade. */
          .chip, #double-btn { transition: opacity 150ms linear; }
        }
        .chip {
          position: absolute;
          inset-block-start: calc(var(--space-3) + var(--safe-area-top, 0px));
          inline-size: 30px;
          block-size: 30px;
          border-radius: var(--radius-full);
          background: var(--capture-chip-fill);
          border: 1.5px solid var(--capture-chip-ring);
          color: var(--color-field-ink, #fff);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          z-index: 5;
        }
        /* The disc stays small so it doesn't compete with the scores, but
           the hit area is the full --touch-target, centred on it — these are
           found by feel at the screen's top corners, one-handed. */
        .chip::after {
          content: '';
          position: absolute;
          inset: calc((var(--touch-target) - 30px) / -2);
        }
        .chip svg { inline-size: 15px; block-size: 15px; stroke: currentColor; fill: none; stroke-width: 2.2; }
        .chip.dots svg { fill: currentColor; stroke: none; }
        #back-btn { inset-inline-start: var(--space-3); }
        #officiating-btn { inset-inline-end: var(--space-3); }

        /* The racks sit visually inside each fencer's half but are siblings
           of the touch-targets, not children — see card-rack.js for why
           (nested interactive roles, and pointer events leaking into the
           scoring gestures). Positioned over the centre of each half. */
        .rack {
          position: absolute;
          inset-block-start: calc(var(--space-4) + var(--safe-area-top, 0px));
          transform: translateX(-50%);
          z-index: 5;
        }
        #rack-a { inset-inline-start: 25%; }
        #rack-b { inset-inline-start: 75%; }
        /* Penalties are history, not the live task — while the clock runs
           they recede with everything else that isn't the time. */
        main[data-running] .rack { opacity: 0.45; }
        @media (prefers-reduced-motion: no-preference) {
          .rack { transition: opacity 240ms linear; }
        }
        @media (max-height: 600px) {
          .rack { inset-block-start: calc(var(--space-2) + var(--safe-area-top, 0px)); }
        }

        #double-btn {
          position: absolute;
          inset-inline-start: 50%;
          inset-block-end: var(--space-3);
          transform: translateX(-50%);
          z-index: 4;
        }
        #double-btn[hidden] { display: none; }

        /* Icon alone — an outline made a rare, secondary action look as
           weighty as the clock it sits beside. */
        .period-btn {
          inline-size: var(--touch-target);
          block-size: var(--touch-target);
          border: none;
          background: none;
          padding: 0;
          color: var(--color-field-ink, #fff);
          opacity: 0.7;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        }
        /* With the log open the column can hold one button or two, so both
           slots stay reserved and neither shifts as they come and go.
           visibility (not display) keeps the height fixed while still
           removing the hidden one from the accessibility tree.

           No !important needed any more. Socle's base sheet used to carry
           [hidden] { display: none !important }, which no plain declaration
           could beat at any specificity. Since 1.4.2 it is a bare
           [hidden] { display: none } at (0,1,0), and this selector is
           (0,3,1), so it simply wins.

           Closed, only ever one button can show, so it simply centres on
           the clock instead of sitting in a reserved two-slot column. */
        main[data-expanded] .period-btn[hidden] {
          display: flex;
          visibility: hidden;
        }
        .period-btn svg { inline-size: 20px; block-size: 20px; }
        /* The undo-style arrow is drawn, not filled like the skip glyphs. */
        #prev-period-btn svg { stroke: currentColor; fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
        .period-btn:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; border-radius: var(--radius-sm); }

        /* Ending a bout lives in the log deck, not under the thumb. It is a
           once-per-bout, hard-to-undo action, and the bottom-right corner
           of a phone held one-handed is the single worst place for it —
           that corner belongs to scoring. Here it is labelled, full width,
           and only reachable after deliberately opening the deck. */
        #complete-icon-btn {
          inline-size: var(--touch-target);
          block-size: var(--touch-target);
          border: none;
          background: none;
          padding: 0;
          color: var(--color-field-ink, #fff);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        }
        #complete-icon-btn[hidden] { display: none; }
        #complete-icon-btn svg { inline-size: 22px; block-size: 22px; stroke: currentColor; fill: none; stroke-width: 2.4; }
        #complete-icon-btn:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; border-radius: var(--radius-sm); }

        .deck-action {
          inline-size: 100%;
          margin-block-start: var(--space-3);
          padding: var(--space-3);
          border-radius: var(--radius-md);
          border: 1.5px solid var(--capture-deck-ring);
          background: none;
          color: var(--color-field-ink, #fff);
          font-family: var(--font-family);
          font-size: var(--font-size-body);
          font-weight: var(--font-weight-bold);
          min-block-size: var(--touch-target-lg);
          cursor: pointer;
        }
        .deck-action[hidden] { display: none; }
        #complete-btn { margin-block-start: var(--space-5); }

        /* The clock sits in a deck that can be pulled up over the fencers
           to reveal the bout log. Only the colour field shrinks — the deck
           itself is never taller than it needs to be, and the log takes
           whatever is left. */
        .deck {
          touch-action: none;
          flex-shrink: 0;
          display: flex;
          flex-direction: column;
          min-block-size: 0;
          position: relative;
          background: var(--color-clock-field-end);
        }
        main[data-expanded] .deck { flex: 1; }
        /* The log is part of the screen the flood takes over: with the deck
           open the clock band is small, and a dark log beneath it would be
           the largest thing in view while the clock ran.
           It *wipes down* from the clock band, mirroring the halves wiping
           up into it — so the colour reads as spreading out from the clock
           in both directions. A crossfade here, next to a wipe above, was
           what made the whole thing look laggy. */
        /* The wipe lives on a wrapper around the log, not on the deck: the
           deck starts at the *top* of the clock band, so a wipe anchored
           there spent its first stretch hidden behind the band and the log
           appeared to start ahead of it. Anchored here it begins exactly at
           the band's lower edge — the same instant and the same seam the
           halves start from above. The band lights up as the source; the
           colour leaves it in both directions at once. */
        .log-wrap {
          flex: 1;
          min-block-size: 0;
          position: relative;
          display: none;
        }
        main[data-expanded] .log-wrap { display: block; }
        .log-wrap::before {
          content: '';
          position: absolute;
          inset: 0;
          z-index: 0;
          background: var(--color-clock-active-end);
          clip-path: inset(0 0 100% 0);
          pointer-events: none;
        }
        main[data-running] .log-wrap::before { clip-path: inset(0 0 0 0); }

        @media (prefers-reduced-motion: no-preference) {
          /* Held back by the clock band's own fade (140ms) — that is how
             long the colour takes to reach the band's lower edge, which is
             where this wipe begins. Waiting a full 300ms (the halves' wipe
             length) was far too long: the halves travel *away* from the
             band, so their duration says nothing about when the colour
             arrives at the other side of it.
             Safe as a constant because the fade is a fixed duration, not a
             distance.
             No delay on the way out: scoring halts the clock, and the
             referee should see that register immediately. */
          /* The colour moves in two steps, reversed on the way out, so it
             always travels *through* the screen rather than appearing on
             all of it at once:
               in   — clock band + fencers, then the log
               out  — the log, then clock band + fencers
             Both steps are the same short length: filling announces, but
             clearing is feedback for a halt the referee just caused, and
             neither should feel like an animation being waited on. */
          .log-wrap::before { transition: clip-path 150ms linear 0ms; }
          main[data-running] .log-wrap::before { transition-delay: 150ms; }
        }

        /* A very flat chevron rather than a pill — it has to read as
           "pull this up" to someone who has never used the app, which a
           featureless bar doesn't. No background band: the extra edge put
           a second line right under the score strip. */
        /* Just the chevron. The drag itself is handled on the whole deck
           (see _attachDeckDrag) rather than by an overlay: an overlay big
           enough to swipe on would also cover the clock digits and the
           period buttons, and a drag is distinguishable from a tap by
           movement alone — so everything underneath stays tappable. */
        .handle {
          position: absolute;
          inset-inline-start: 50%;
          inset-block-start: 0;
          transform: translateX(-50%);
          z-index: 3;
          border: none;
          background: none;
          padding: var(--space-2) var(--space-6);
          cursor: grab;
          touch-action: none;
          display: flex;
          justify-content: center;
        }
        /* Push the weapon/period line clear of the pull chevron, which
           overlays this area when the deck is open. */
        main[data-expanded] #match-timer { --band-pad-top: var(--space-8); }
        .handle svg { inline-size: 40px; block-size: 10px; stroke: var(--capture-handle-ink); fill: none; stroke-width: 2; stroke-linecap: round; }
        main[data-expanded] .handle svg { transform: rotate(180deg); }
        @media (prefers-reduced-motion: no-preference) {
          .handle svg { transition: transform 220ms cubic-bezier(0.05, 0.7, 0.1, 1); }
        }
        .handle:focus-visible { outline: 2px solid var(--color-field-ink, #fff); outline-offset: -4px; }

        /* Rows are opaque by default, because a revealed action sits behind
           them. While the clock runs nothing in the log can be swiped (see
           _guardLogWhileRunning), so rows go back to letting the flood show
           through. */
        main[data-running] #bout-log { --log-row-fill: rgba(255, 255, 255, 0.06); }

        /* The pane scrolls; <bout-log> inside it owns its own rows. */
        .log-pane {
          position: absolute;
          inset: 0;
          z-index: 1;
          overflow-y: auto;
          /* The log scrolls normally and keeps its own overscroll to
             itself, so reaching its end never bubbles out to the page. */
          touch-action: pan-y;
          overscroll-behavior: contain;
          padding: var(--space-3) var(--space-4);
          padding-block-end: calc(var(--space-4) + var(--safe-area-bottom, 0px));
        }


        /* Expanded: the fencers compress to a strip roughly where the card
           racks sat, the clock gives up most of its size, and what's left
           is log. Nothing is hidden that the referee still needs. */
        main[data-expanded] .field { flex: 0 0 76px; }
        main[data-expanded] touch-target { --score-size: 1.85rem; }
        main[data-expanded] .rack { display: none; }
        /* The double control stays reachable with the log open — épée bouts
           are exactly when a referee is checking the log mid-bout. Same
           element and same hold-to-score gesture, just reduced to a "+"
           that fits the compressed strip. */
        main[data-expanded] #double-btn {
          inset-block-end: auto;
          inset-block-start: 50%;
          transform: translate(-50%, -50%);
          min-block-size: 34px;
          padding-inline: var(--space-4);
        }
        main[data-expanded] #match-timer { --clock-size: 2rem; --band-min: 0px; }

        @media (prefers-reduced-motion: no-preference) {
          .field { transition: flex-basis 260ms cubic-bezier(0.05, 0.7, 0.1, 1); }
        }

        button.primary {
          background: var(--color-accent);
          color: var(--color-on-accent);
          border: none;
          border-radius: var(--radius-md);
          padding: var(--space-2) var(--space-4);
          font-size: var(--font-size-body);
          font-family: var(--font-family);
          font-weight: var(--font-weight-bold);
          min-block-size: var(--touch-target);
          cursor: pointer;
        }
        button.secondary {
          background: var(--color-surface);
          color: var(--color-text-primary);
          border: 1px solid var(--color-border);
          border-radius: var(--radius-md);
          padding: var(--space-2) var(--space-4);
          font-size: var(--font-size-body);
          font-family: var(--font-family);
          min-block-size: var(--touch-target);
          cursor: pointer;
        }

        h3 {
          font-size: var(--font-size-caption);
          text-transform: uppercase;
          letter-spacing: 0.06em;
          color: var(--color-text-secondary);
          margin-block: var(--space-3) var(--space-2);
        }
        h3:first-child { margin-block-start: 0; }

        .priority-note { color: var(--color-text-secondary); font-size: var(--font-size-caption); }
`;
