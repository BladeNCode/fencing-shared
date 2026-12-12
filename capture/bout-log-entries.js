// The bout log's content: event lists in, HTML out. Pure — no DOM, no store,
// no `this` — so the pairing rules below are testable without mounting
// anything. <bout-log> (bout-log.js) owns the DOM and the gestures.
//
// Shared because the capture screen is: every app that captures a bout shows
// its log, and the pairing rules (a red card and its point are one row, a
// double is one row) must read the same everywhere.
import { t } from 'socle/core/strings.js';
import { escapeHtml, sideName, clockStampText, cardInline, cardMark } from './format.js';

// A VOIDED ROW SHOWS NO SCORE. Who and when, struck through, and nothing else.
//
// It used to show the score the touch held while it counted, which is the
// truthful value for that one row and unreadable as a column. Non-contiguous
// voids freeze each struck row at a different moment, so the numbers down the
// log are ordered by when each touch was VOIDED while the rows themselves are
// ordered by when each touch HAPPENED — two sequences interleaved in one
// column. A real bout produced:
//
//     ~~Red 3-4~~   frozen 3rd
//     ~~Red 4-4~~   frozen 1st  <- the high-water mark, stranded mid-list
//     ~~Red 3-3~~   frozen 4th
//     ~~Green 4-2~~ frozen 2nd
//       Green 3-2   live
//
// which cannot be read as a tally because it is not one. The number on a
// struck row answers a question nobody asks — what the board said at an
// instant since undone — while corrupting the one everybody asks. The live
// rows alone are a valid sequence, and now they are the only scores shown.
//
// The fold still freezes scoreAfter on a voided touch (see
// schema/bout.js). That is now about the stored value being
// correct for exports and future consumers, not about display.
const whoLabel = (side, score, voided) => (voided
  ? t('capture.row.touch.voided', { fencer: sideName(side) })
  : t('capture.row.touch', { fencer: sideName(side), score }));

// The swipe action's icon: a struck circle — "no longer counts", not a bin,
// because nothing is deleted.
const VOID_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M6.5 17.5l11-11"/></svg>';

// One log row. A row that can still be corrected is a <swipe-row> with its
// action behind it — swipe to reveal, tap to act, undo from the toast, the
// same pattern as the bout list. A voided row, a withdrawn card or a timeout
// has nothing to act on, so it is a plain row that looks the same and has no
// reveal to find. `attrs` is already escaped; `actionKey` names the action.
function row({ classes, attrs, who, detail = '', at, actionKey }) {
  // Spaces between the spans: invisible in the flex row, but they keep the
  // row's plain text readable ("Green — 1–0 P1 3:00", not "1–0P1").
  const line = `<div class="line"><span class="who">${who}</span> <span class="detail">${detail}</span> <span class="at">${at}</span></div>`;
  if (!actionKey) {
    return `<li class="log-entry"><div class="log-row ${classes}" ${attrs}>${line}</div></li>`;
  }
  const label = escapeHtml(t(actionKey));
  return `<li class="log-entry"><swipe-row class="log-row ${classes}" ${attrs}><button type="button" slot="action" class="log-action" aria-label="${label}">${VOID_ICON}</button>${line}</swipe-row></li>`;
}

function touchRow(touch, showPeriod) {
  // Scores are sanitized to integers by the shared reducer, but coerce again
  // here so this template doesn't depend on that to be safe.
  const a = Number(touch.scoreAfter?.A ?? 0);
  const b = Number(touch.scoreAfter?.B ?? 0);
  // No "valid" any more: the score on the left already says the touch
  // counted, so that column is better spent on when it happened.
  return row({
    classes: touch.voided ? 'voided' : '',
    attrs: `data-kind="touch" data-event-id="${escapeHtml(touch.eventId)}" data-side="${escapeHtml(touch.scoredBy)}"`,
    who: escapeHtml(whoLabel(touch.scoredBy, `${a}–${b}`, touch.voided)),
    at: clockStampText(touch, showPeriod),
    actionKey: touch.voided ? null : 'capture.log.void',
  });
}

// A red card and the point it awards are dispatched as two events (so the
// score flows through the normal touch machinery), but they are one act and
// must read — and undo — as one. Pair them here rather than leaving the
// reader to infer it from two adjacent rows.
function buildLogEntries(touches, officiating) {
  const chronological = [
    ...touches.map(touch => ({ ...touch, kind: 'touch' })),
    ...officiating,
  ].sort((a, b) => (a.occurredAt ?? 0) - (b.occurredAt ?? 0));

  const consumed = new Set();
  const items = [];

  // A touch awarded by a card belongs to that card's row and must never be
  // emitted on its own, whatever order it sorts in.
  //
  // THE BUG THIS FIXES. A red card awards a point, dispatched as a real
  // touch:scored so it flows through the normal scoring machinery. _issueCard
  // awaits the card's dispatch before dispatching the touch, and the pairing
  // below relied on that producing an earlier timestamp for the card. But
  // dispatch() stamps Date.now(), which has 1ms resolution — on a fast device
  // the awaited IDB round-trip finishes inside the same millisecond, both
  // events get the SAME occurredAt, and Array.sort is stable, so the touch
  // (spread first above) sorts ahead of its own card.
  //
  // The loop then reached the touch first, found no pairId, and pushed it as a
  // standalone row WITHOUT adding it to `consumed` — so when the card came up
  // it still matched the same touch and folded it in again. One touch, two
  // rows: the referee saw the point listed twice, once attributed to the card
  // and once bare, at an identical timestamp and score.
  //
  // CI on a fast runner found it. Pairing on cardId with no reference to order
  // removes the dependency; reordering the sort would only move the luck.
  const claimedByCard = new Set(
    chronological.filter(x => x.kind === 'touch'
      && x.awardedByCardId
      && officiating.some(o => o.kind === 'card' && o.cardId === x.awardedByCardId)),
  );

  for (let i = 0; i < chronological.length; i += 1) {
    const entry = chronological[i];
    if (consumed.has(entry)) continue;
    if (claimedByCard.has(entry)) continue;

    // A double touch is two events that happened at once — one row.
    if (entry.kind === 'touch' && entry.pairId) {
      const pair = chronological.filter(x => x.kind === 'touch' && x.pairId === entry.pairId);
      pair.forEach(x => consumed.add(x));
      items.push({ ...entry, kind: 'double', members: pair });
      continue;
    }

    // A red card and the point it awards are one act. Linked by cardId, so
    // a fencer holding several reds has each point attached to the card
    // that caused it rather than to whichever came first.
    if (entry.kind === 'card') {
      let item = entry;
      if (entry.cardType === 'red') {
        const point = chronological.find(x =>
          !consumed.has(x) && x.kind === 'touch' && x.awardedByCardId === entry.cardId);
        if (point) {
          consumed.add(point);
          item = { ...entry, kind: 'card-point', point };
        }
      }

      // Withdrawing it is not a second thing that happened — it is this
      // one, undone. Fold its withdrawals and reinstatements (undo) in, so
      // the reader sees one row, struck through if it currently stands
      // withdrawn, rather than several they have to connect.
      const changes = chronological.filter(x =>
        !consumed.has(x)
        && (x.kind === 'card-revoked' || x.kind === 'card-reinstated')
        && x.targetCardId === entry.cardId);
      changes.forEach(x => consumed.add(x));
      if (changes.at(-1)?.kind === 'card-revoked') item = { ...item, withdrawn: true };

      items.push(item);
      continue;
    }

    items.push(entry);
  }

  // Newest first: the last thing that happened is what a referee is
  // checking, and it should not require scrolling to the bottom.
  return items.reverse();
}

function doubleRow(e, showPeriod) {
  const a = Number(e.scoreAfter?.A ?? 0);
  const b = Number(e.scoreAfter?.B ?? 0);
  const voided = e.members.every(m => m.voided);
  const ids = e.members.map(m => m.eventId).join(' ');
  return row({
    classes: voided ? 'voided' : '',
    attrs: `data-kind="double" data-event-ids="${escapeHtml(ids)}"`,
    who: escapeHtml(voided ? t('capture.row.double.voided') : t('capture.row.double', { score: `${a}–${b}` })),
    at: clockStampText(e, showPeriod),
    actionKey: voided ? null : 'capture.log.void',
  });
}

function cardPointRow(e, showPeriod) {
  const touch = e.point;
  const a = Number(touch.scoreAfter?.A ?? 0);
  const b = Number(touch.scoreAfter?.B ?? 0);
  // Reads like every other row: who scored and the running score on the
  // left, the reason on the right. The stripe follows the fencer who
  // *gained* the point, not the one penalised — the log is a record of the
  // score, and a green stripe on the row that put Green ahead is what a
  // referee scanning it expects. The reason on the right is worded exactly
  // like any other card row ("Red — 🟥 red card"), so a red reads the same as
  // a yellow wherever it sits.
  const struck = touch.voided || e.withdrawn;
  return row({
    classes: struck ? 'voided' : '',
    attrs: `data-kind="card-point" data-side="${escapeHtml(touch.scoredBy)}" data-card-id="${escapeHtml(e.cardId ?? '')}"`,
    who: escapeHtml(whoLabel(touch.scoredBy, `${a}–${b}`, struck)),
    detail: escapeHtml(t('capture.row.card', { fencer: sideName(e.against), mark: cardMark(e.cardType), card: cardInline(e.cardType) })),
    at: clockStampText(e, showPeriod),
    actionKey: struck ? null : 'capture.log.withdraw',
  });
}

// Cards and timeouts share the log with touches — they're part of the same
// story and reading them in separate lists made their order guesswork.
//
// One key per whole row, fencer included — never "{fencer} — " glued onto a
// translated fragment, because word order is not universal. A kind this
// build does not know (a peer app's officiating event) shows its raw kind,
// so it is visible rather than silently dropped.
function officiatingRow(e, showPeriod) {
  const params = {
    fencer: sideName(e.against ?? e.calledBy ?? ''),
    mark: cardMark(e.cardType),
    card: cardInline(e.cardType),
  };
  const key = {
    card: 'capture.row.card',
    'card-revoked': 'capture.row.card-withdrawn',
    timeout: 'capture.row.timeout',
  }[e.kind];
  const label = key ? t(key, params) : String(e.kind ?? '');
  const struck = e.kind === 'card-revoked' || e.withdrawn;

  return row({
    classes: `officiating ${struck ? 'voided' : ''}`,
    attrs: `data-kind="${escapeHtml(e.kind ?? '')}" data-card-id="${escapeHtml(e.cardId ?? '')}" data-card-type="${escapeHtml(e.cardType ?? '')}"`,
    who: escapeHtml(label),
    at: clockStampText(e, showPeriod),
    actionKey: e.kind === 'card' && !struck ? 'capture.log.withdraw' : null,
  });
}

// Entries to markup, including the period dividers.
//
// Dividers are derived from the `period` already on each entry. Nothing is
// stored for them: a period change is not an event, and this deliberately
// does not invent one. The log is newest-first, so a period heading sits
// above its own group.
export function renderLogHtml(touches, officiating, { showPeriod }) {
  const entries = buildLogEntries(touches, officiating);
  const html = [];
  let shownPeriod = null;

  for (const e of entries) {
    const period = Number(e.period);
    if (showPeriod && Number.isFinite(period) && period !== shownPeriod) {
      shownPeriod = period;
      html.push(`<li class="log-divider" aria-hidden="true">${escapeHtml(t('capture.row.period', { period }))}</li>`);
    }
    if (e.kind === 'touch') html.push(touchRow(e, showPeriod));
    else if (e.kind === 'double') html.push(doubleRow(e, showPeriod));
    else if (e.kind === 'card-point') html.push(cardPointRow(e, showPeriod));
    else html.push(officiatingRow(e, showPeriod));
  }

  return { html: html.join(''), entryCount: entries.length };
}
