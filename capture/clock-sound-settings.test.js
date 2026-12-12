// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './clock-sound-settings.js';

describe('clock-sound-settings', () => {
  let el;
  let changes;
  const $ = sel => el.shadowRoot.querySelector(sel);
  const marks = () => [...el.shadowRoot.querySelectorAll('#warn-marks button')];

  beforeEach(() => {
    el = document.createElement('clock-sound-settings');
    changes = [];
    el.addEventListener('sound-prefs-change', e => changes.push(e.detail.prefs));
    el.marks = [60, 30, 10];
    el.prefs = { enabled: true, volume: 0.5, warnAt: [30] };
    document.body.appendChild(el);
  });

  afterEach(() => { document.body.innerHTML = ''; });

  it('shows the prefs it is given', () => {
    expect($('#sound-enabled').checked).toBe(true);
    expect($('#sound-volume').value).toBe('50');
    expect(marks().map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
  });

  it('labels whole minutes as minutes, not as 60 seconds', () => {
    expect(marks().map(b => b.textContent)).toEqual(['1 min', '30s', '10s']);
  });

  it('reports the whole new set when a mark is toggled', () => {
    marks()[2].click();
    expect(changes).toEqual([{ enabled: true, volume: 0.5, warnAt: [30, 10] }]);
    marks()[1].click();
    expect(changes[1].warnAt).toEqual([10]);
  });

  it('hides volume and marks while muted, rather than showing dead controls', () => {
    $('#sound-enabled').checked = false;
    $('#sound-enabled').dispatchEvent(new Event('change'));
    expect(changes.at(-1).enabled).toBe(false);
    expect($('#sound-volume-field').hidden).toBe(true);
    expect($('#warn-field').hidden).toBe(true);
  });

  it('reports volume as 0–1', () => {
    $('#sound-volume').value = '25';
    $('#sound-volume').dispatchEvent(new Event('input'));
    expect(changes.at(-1).volume).toBe(0.25);
  });
});
