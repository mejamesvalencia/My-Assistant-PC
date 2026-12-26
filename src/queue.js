// Queue rule (James, 24 Dec 2026): supply only (installed by the client) = Priority; installed by DGA = Usual;
// both in one quote = split, supply-only part first. One place, so the rule is easy to change.
const list = (a) => a.map((i) => i.code).join(', ');
const methods = (a) => [...new Set(a.map((i) => `${i.fit || 'Fit not stated'} by ${i.by}`))];
function decide(items) {
  const sup = items.filter((i) => i.by === 'Client'), dga = items.filter((i) => i.by === 'DGA'), unk = items.filter((i) => !i.by);
  const part = (name, a, queue) => ({ name, queue, methods: methods(a), items: list(a), count: a.length });
  let kind = 'unknown', parts = [];
  if (unk.length || !items.length) kind = 'unknown';
  else if (sup.length && dga.length) { kind = 'split'; parts = [part('P1', sup, 'priority'), part('P2', dga, 'usual')]; }
  else if (sup.length) { kind = 'priority'; parts = [part('', sup, 'priority')]; }
  else { kind = 'usual'; parts = [part('', dga, 'usual')]; }
  const unusual = dga.filter((i) => i.fit === 'Brick-In' || i.fit === 'Clad-fit');
  return { kind, parts, unknown: list(unk), oz: list(items.filter((i) => i.oz)), unusual: list(unusual) };
}
module.exports = { decide };
