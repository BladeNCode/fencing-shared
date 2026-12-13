// @vitest-environment happy-dom
// <card-picker> on its own: options in through open(), card-apply / picker-close
// out. Paging is CSS scroll-snap, so a test pages it the way the browser
// does — by moving scrollLeft and firing scroll. happy-dom lays nothing out,
// so clientWidth is 0 and the picker treats a page as 1px wide.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './card-picker.js';

describe('card-picker', () => {
  let el;
  let applied;
  let closed;
  const sr = () => el.shadowRoot;
  const apply = () => sr().querySelector('#apply');
  const pageTo = index => {
    sr().querySelector('#pages').scrollLeft = index;
    sr().querySelector('#pages').dispatchEvent(new Event('scroll'));
  };

  beforeEach(() => {
    el = document.createElement('card-picker');
    applied = [];
    closed = 0;
    el.addEventListener('card-apply', e => applied.push(e.detail));
    el.addEventListener('picker-close', () => { closed += 1; });
    document.body.appendChild(el);
  });

  afterEach(() => { document.body.innerHTML = ''; });

  it('opens on the first option, one page per card, applying it to the named fencer', () => {
    el.open({ side: 'A', label: 'Dupont', options: ['yellow', 'red', 'black'], counts: {} });
    expect(el.hasAttribute('open')).toBe(true);
    expect([...sr().querySelectorAll('.page')].map(p => p.dataset.type)).toEqual(['yellow', 'red', 'black']);
    expect(el.currentCard).toBe('yellow');
    expect(apply().disabled).toBe(false);
    expect(apply().textContent).toContain('Dupont');
    expect(sr().activeElement).toBe(apply());
  });

  it('applies the card on screen, then closes', () => {
    el.open({ side: 'B', label: 'Rossi', options: ['yellow', 'red', 'black'], counts: {} });
    pageTo(1);
    expect(el.currentCard).toBe('red');
    expect(el.style.getPropertyValue('--card-bg')).not.toBe('');
    apply().click();
    expect(applied).toEqual([{ side: 'B', cardType: 'red' }]);
    expect(closed).toBe(1);
    expect(el.hasAttribute('open')).toBe(false);
  });

  it('ignores scroll positions past either end', () => {
    el.open({ side: 'A', label: 'A', options: ['red', 'black'], counts: {} });
    pageTo(5);
    expect(el.currentCard).toBe('red');
  });

  it('a card already held at its ceiling cannot be given again', () => {
    el.open({ side: 'A', label: 'A', options: ['red', 'black'], counts: { black: 1, red: 2 } });
    expect(apply().disabled).toBe(false); // reds accumulate
    pageTo(1);
    expect(el.currentCard).toBe('black');
    expect(apply().disabled).toBe(true);
    apply().disabled = false; // even if the disabled state is bypassed
    apply().click();
    expect(applied).toEqual([]);
  });

  it('shows what the fencer already holds on each page', () => {
    el.open({ side: 'A', label: 'A', options: ['red', 'black'], counts: { red: 2 } });
    const held = [...sr().querySelectorAll('.page .held')];
    expect(held[0].classList.contains('none')).toBe(false);
    expect(held[1].classList.contains('none')).toBe(true);
    expect(held[0].textContent).not.toBe(held[1].textContent);
  });

  it('hides the paging dots and hint when there is only one card to give', () => {
    el.open({ side: 'A', label: 'A', options: ['red'], counts: {} });
    expect(sr().querySelector('#dots').hidden).toBe(true);
    expect(sr().querySelector('#hint').hidden).toBe(true);
  });

  it('sets the fencer label as text, never as markup', () => {
    el.open({ side: 'A', label: '<img src=x onerror=alert(1)>', options: ['red'], counts: {} });
    const forEl = sr().querySelector('.page .for');
    expect(forEl.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(forEl.querySelector('img')).toBeNull();
  });

  it('falls back to the side when there is no label, and to every card when no options are given', () => {
    el.open({ side: 'B' });
    expect(sr().querySelector('.page .for').textContent).toBe('B');
    expect(sr().querySelectorAll('.page')).toHaveLength(3);
  });

  it('does not open with nothing to give, or with only unknown cards', () => {
    el.open({ side: 'A', label: 'A', options: [] });
    el.open({ side: 'A', label: 'A', options: ['purple'] });
    expect(el.hasAttribute('open')).toBe(false);
  });

  it('Escape and Cancel both close without giving anything', () => {
    el.open({ side: 'A', label: 'A', options: ['red'], counts: {} });
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    el.open({ side: 'A', label: 'A', options: ['red'], counts: {} });
    sr().querySelector('#cancel').click();
    expect(closed).toBe(2);
    expect(applied).toEqual([]);
  });
});
