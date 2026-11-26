// @vitest-environment happy-dom
//
// Shared across the bladencode fencing apps. Runs from the consuming app via
// its `app/shared/**/*.test.js` glob, against that app's Socle version.
//
// Scope: the keyboard and ARIA surface. The pointer paths — hold-to-score,
// tap-to-halt — come from the Gestures mixin and are covered against real
// pointer events in tests/e2e/capture.spec.js, because happy-dom does not
// fire a realistic pointer sequence.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import 'socle/core/app-element.js';
import './touch-target.js';

HTMLElement.prototype.setPointerCapture = () => {};
HTMLElement.prototype.releasePointerCapture = () => {};

const key = (el, k) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
};

describe('touch-target', () => {
  let el;
  let scores;

  beforeEach(() => {
    el = document.createElement('touch-target');
    el.setAttribute('side', 'A');
    el.setAttribute('label', 'Dupont');
    el.setAttribute('score', '3');
    document.body.append(el);
    scores = [];
    el.addEventListener('touch-score', () => scores.push(Date.now()));
  });

  afterEach(() => {
    el.remove();
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  describe('keyboard scoring', () => {
    // The hold gesture exists to resist stray contact on a large touch
    // surface. A key has no stray-contact problem, so the keyboard path is
    // deliberately a single press rather than a held key.
    it('scores on Enter', () => {
      key(el, 'Enter');
      expect(scores).toHaveLength(1);
    });

    it('scores on Space', () => {
      key(el, ' ');
      expect(scores).toHaveLength(1);
    });

    it('ignores every other key', () => {
      for (const k of ['a', 'Escape', 'Tab', 'ArrowLeft', 'Shift']) key(el, k);
      expect(scores).toHaveLength(0);
    });

    it('prevents the default action, so Space does not also scroll the page', () => {
      expect(key(el, ' ').defaultPrevented).toBe(true);
    });

    it('does not prevent the default for keys it ignores', () => {
      expect(key(el, 'Tab').defaultPrevented).toBe(false);
    });

    it('emits an event that escapes the shadow root, as the page listens outside it', () => {
      const seen = [];
      document.body.addEventListener('touch-score', e => seen.push(e));
      key(el, 'Enter');
      expect(seen).toHaveLength(1);
      expect(seen[0].composed).toBe(true);
    });

    it('scores once per press, not once per handler', () => {
      key(el, 'Enter');
      key(el, 'Enter');
      key(el, ' ');
      expect(scores).toHaveLength(3);
    });
  });

  describe('the flash that confirms a point registered', () => {
    beforeEach(() => vi.useFakeTimers());

    it('is set immediately and cleared on its own', () => {
      key(el, 'Enter');
      expect(el.hasAttribute('data-flash')).toBe(true);
      vi.advanceTimersByTime(140);
      expect(el.hasAttribute('data-flash')).toBe(false);
    });
  });

  describe('assistive technology', () => {
    it('presents as a button', () => {
      expect(el.getAttribute('role')).toBe('button');
    });

    it('is reachable by tab', () => {
      expect(el.getAttribute('tabindex')).toBe('0');
    });

    it('does not override an author-supplied tabindex', () => {
      const own = document.createElement('touch-target');
      own.setAttribute('tabindex', '-1');
      document.body.append(own);
      expect(own.getAttribute('tabindex')).toBe('-1');
    });

    it('announces the fencer and the score, not just "button"', () => {
      const label = el.getAttribute('aria-label');
      expect(label).toContain('Dupont');
      expect(label).toContain('3');
    });

    it('keeps the label in step with the score', () => {
      el.setAttribute('score', '7');
      expect(el.getAttribute('aria-label')).toContain('7');
    });

    it('keeps the label in step with the fencer name', () => {
      el.setAttribute('label', 'Martín');
      expect(el.getAttribute('aria-label')).toContain('Martín');
    });

    // Without the app's string table registered, t() returns the key itself.
    // Asserting the absence of a key catches a missing defineStrings() call,
    // which otherwise ships a button that reads "touch-target.label" aloud.
    it('resolves its strings rather than announcing a translation key', () => {
      expect(el.getAttribute('aria-label')).not.toContain('touch-target.label');
    });

    it('falls back to the side when there is no name yet', () => {
      const unnamed = document.createElement('touch-target');
      unnamed.setAttribute('side', 'B');
      document.body.append(unnamed);
      expect(unnamed.getAttribute('aria-label')).toContain('B');
    });

    it('drops the score from the compact label, which has no room for it', () => {
      const compact = document.createElement('touch-target');
      compact.setAttribute('compact', '');
      compact.setAttribute('label', 'Dupont');
      compact.setAttribute('score', '9');
      document.body.append(compact);
      const label = compact.getAttribute('aria-label');
      expect(label).toContain('Dupont');
      expect(label).not.toContain('9');
    });
  });

  describe('rendering', () => {
    it('shows the name and score it was given', () => {
      const text = id => el.shadowRoot.querySelector(id).textContent;
      expect(text('#name')).toBe('Dupont');
      expect(text('#score')).toBe('3');
    });

    it('shows a zero score rather than an empty box when none is set', () => {
      const bare = document.createElement('touch-target');
      bare.setAttribute('side', 'A');
      document.body.append(bare);
      expect(bare.shadowRoot.querySelector('#score').textContent).toBe('0');
    });
  });
});
