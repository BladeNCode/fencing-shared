// The capture screen's fixed colours. Part of the components, not of any app's
// theme, and deliberately not themeable: the scoring field stands in for the
// physical scoring apparatus, which does not change colour because a phone
// switched to dark mode or because a different app is hosting it. Every
// fencing app that captures a bout shows these exact colours.
//
// These used to be defined in Point Capture's index.html, with each component
// carrying its own var(--x, fallback). The fallbacks had drifted (the running
// flood fell back to a steel blue long after the real one became violet), so a
// second app hosting the components would have got a different screen. Each
// capture component now applies `paletteDeclarations` to its own :host, which
// makes it correct standalone and identical everywhere.
//
// Contrast notes are kept with the values they justify. Change a value only
// with a fresh measurement against what sits on it.

export const PALETTE = Object.freeze({
  // Full-bleed fencer halves. Luminance-matched: the original pair was picked
  // per side and green came out ~50% brighter (0.111 vs 0.074) — invisible
  // while each half shows only its own colour, conspicuous once the cross-fill
  // flash puts both on screen within the same second. Both now sit at ~0.092,
  // scaled in linear light so only lightness moved. White ink clears 7.4:1.
  '--color-side-a-field':     '#1C6145',
  '--color-side-a-field-end': '#134331',
  '--color-side-b-field':     '#99322C',
  '--color-side-b-field-end': '#6C201D',

  // Halted clock band: near-black, so halted and running separate on value
  // and saturation, not on hue alone.
  '--color-clock-field':      '#14171A',
  '--color-clock-field-end':  '#0B0D0F',
  '--color-field-ink':        '#FFFFFF',

  // Clock-running flood: one colour over the whole screen, so "is time on?"
  // reads from across the piste. Violet because every other candidate is
  // spoken for — green and red are the fencers, yellow/red/black are cards.
  // White clears 8.5:1 on it.
  '--color-clock-active':     '#5B32A8',
  '--color-clock-active-end': '#3B1F73',

  // Fencer names while the flood is up. The normal side colours fail on violet
  // (#E5382F lands at 2.7:1), so these are lightened variants at 4.5:1+.
  '--color-side-a-on-active': '#3DD68C',
  '--color-side-b-on-active': '#FFB3AD',

  // Scores while running. Large text, so a 3:1 floor: green is muted to sit
  // level with red rather than reading brighter.
  '--color-side-a-score-active': '#63B391',
  '--color-side-b-score-active': '#FFB3AD',

  // "Changed since the clock last stopped" — a touch or a card, amber until
  // the clock restarts. Deliberately not card-yellow: it must read as its own
  // signal, not as a second yellow card.
  '--color-score-pending': '#FFB300',

  // Card fills, as the physical cards. Shared by the rack, the picker and the
  // pending dot so a red card is the same red everywhere.
  '--color-card-yellow': '#E8B923',
  '--color-card-red':    '#E5382F',
  '--color-card-black':  '#15181B',
});

// Ink on each card's fill, for the full-screen picker.
export const CARD_INK = Object.freeze({ yellow: '#1A1A1A', red: '#FFFFFF', black: '#FFFFFF' });
export const CARD_FILL = Object.freeze({
  yellow: PALETTE['--color-card-yellow'],
  red:    PALETTE['--color-card-red'],
  black:  PALETTE['--color-card-black'],
});

// For a component's :host rule: `:host { ${paletteDeclarations} ... }`.
export const paletteDeclarations = Object.entries(PALETTE)
  .map(([name, value]) => `${name}: ${value};`)
  .join(' ');
