import { AppElement } from 'socle/core/app-element.js';
import { t } from 'socle/core/strings.js';

// Shared across the bladencode fencing apps. The clock's sound settings: on or
// off, volume, and which seconds-remaining marks beep.
//
// UI tier, and deliberately storage-free. Where these live is the host app's
// call — Point Capture keeps them in localStorage because they belong to this
// device in this hall, not to the bout — so this only renders what it is
// given and reports what the referee changed.
//
// PUBLIC INTERFACE
//   properties  prefs   { enabled, volume (0–1), warnAt: number[] }
//               marks   the seconds-remaining marks offered, e.g. [60, 30, 10]
//   event       sound-prefs-change   { prefs } — the whole new set, not a
//                                    patch, so the host can store it as is
class ClockSoundSettings extends AppElement {
  template() {
    return `
      <style>
        :host { display: block; }
        .switch { display: flex; align-items: center; gap: var(--space-3); margin-block-end: var(--space-3); font-size: var(--font-size-body); min-block-size: var(--touch-target); }
        .switch input { inline-size: 22px; block-size: 22px; flex-shrink: 0; accent-color: var(--color-accent); }
        .setting { display: flex; flex-direction: column; gap: var(--space-2); margin-block-end: var(--space-3); font-size: var(--font-size-caption); color: var(--color-text-secondary); }
        .setting input[type="range"] { inline-size: 100%; min-block-size: var(--touch-target); accent-color: var(--color-accent); }
        .setting[hidden] { display: none; }
        .marks { display: flex; gap: var(--space-2); }
        .marks button {
          flex: 1;
          min-block-size: var(--touch-target);
          border-radius: var(--radius-md);
          border: 1px solid var(--color-border);
          background: var(--color-bg);
          color: var(--color-text-primary);
          font-family: var(--font-family);
          font-size: var(--font-size-caption);
          cursor: pointer;
        }
        .marks button[aria-pressed="true"] {
          border-color: var(--color-accent);
          background: var(--color-accent-subtle);
          font-weight: var(--font-weight-bold);
        }
      </style>
      <label class="switch">
        <input type="checkbox" id="sound-enabled">
        <span id="toggle-label"></span>
      </label>
      <label class="setting" id="sound-volume-field">
        <span id="volume-label"></span>
        <input type="range" id="sound-volume" min="0" max="100" step="5">
      </label>
      <div class="setting" id="warn-field">
        <span id="warn-label"></span>
        <div class="marks" id="warn-marks"></div>
      </div>
    `;
  }

  subscribe() {
    const sr = this.shadowRoot;
    sr.querySelector('#toggle-label').textContent = t('capture.sound.toggle');
    sr.querySelector('#volume-label').textContent = t('capture.sound.volume');
    sr.querySelector('#warn-label').textContent = t('capture.sound.warn');

    this.listen(sr.querySelector('#sound-enabled'), 'change', e => this._change({ enabled: e.target.checked }));
    this.listen(sr.querySelector('#sound-volume'), 'input', e => this._change({ volume: Number(e.target.value) / 100 }));
    this.listen(sr.querySelector('#warn-marks'), 'click', e => {
      const btn = e.target.closest('button[data-mark]');
      if (!btn) return;
      const mark = Number(btn.dataset.mark);
      const current = this.prefs.warnAt;
      this._change({ warnAt: current.includes(mark) ? current.filter(m => m !== mark) : [...current, mark] });
    });

    this._renderMarks();
    this._apply();
  }

  get prefs() {
    const p = this._prefs ?? {};
    return { enabled: p.enabled ?? true, volume: p.volume ?? 1, warnAt: p.warnAt ?? [] };
  }
  set prefs(value) { this._prefs = { ...value }; this._apply(); }

  get marks() { return this._marks ?? [60, 30, 10]; }
  set marks(value) { this._marks = [...(value ?? [])]; this._renderMarks(); this._apply(); }

  _change(patch) {
    this._prefs = { ...this.prefs, ...patch };
    this._apply();
    this.dispatchEvent(new CustomEvent('sound-prefs-change', {
      bubbles: true, composed: true, detail: { prefs: this.prefs },
    }));
  }

  // The mark buttons are built once per set of marks; toggling only flips
  // aria-pressed in _apply().
  _renderMarks() {
    const container = this.shadowRoot?.querySelector('#warn-marks');
    if (!container) return;
    container.replaceChildren(...this.marks.map(mark => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.mark = String(mark);
      btn.textContent = markLabel(mark);
      return btn;
    }));
  }

  _apply() {
    const sr = this.shadowRoot;
    if (!sr?.querySelector('#sound-enabled')) return;
    const { enabled, volume, warnAt } = this.prefs;
    sr.querySelector('#sound-enabled').checked = enabled;
    sr.querySelector('#sound-volume').value = String(Math.round(volume * 100));
    // Volume and marks are meaningless while muted — hidden rather than
    // disabled, so the sheet never shows a control that looks broken.
    sr.querySelector('#sound-volume-field').hidden = !enabled;
    sr.querySelector('#warn-field').hidden = !enabled;
    for (const btn of sr.querySelectorAll('#warn-marks button')) {
      btn.setAttribute('aria-pressed', String(warnAt.includes(Number(btn.dataset.mark))));
    }
  }
}

// Whole minutes get their own key: "60s" is not how anyone says it.
function markLabel(seconds) {
  return seconds % 60 === 0
    ? t('capture.sound.mark.minutes', { minutes: seconds / 60 })
    : t('capture.sound.mark.seconds', { seconds });
}

customElements.define('clock-sound-settings', ClockSoundSettings);
