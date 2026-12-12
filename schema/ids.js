// Caller-supplied ids for anything another event may later reference (a
// touch, a card, a bout, a double's pairId). See the IDENTITY RULE in bout.js:
// the store's own event id does not exist yet at dispatch time, so an event
// cannot use it to point at something it creates in the same breath.
//
// crypto.randomUUID needs a secure context, and a phone on a LAN IP over plain
// HTTP is not one; getRandomValues works everywhere, including Node.
export function newId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
    (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
}
