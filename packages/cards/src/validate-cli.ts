import { validateDeck } from '@octopus/engine';
import { defaultRuleset, SAMPLE_DECKS } from './index.ts';

const rs = defaultRuleset();
let failed = 0;
for (const deck of SAMPLE_DECKS) {
  const r = validateDeck(rs, deck);
  const ok = r.errors.length === 0;
  if (!ok) failed++;
  console.log(`${ok ? 'OK  ' : 'LỖI '} ${deck.id.padEnd(10)} ngân sách ${String(r.budget).padStart(3)}/${rs.config.deckBudget}${ok ? '' : '  → ' + r.errors.join('; ')}`);
}
process.exit(failed ? 1 : 0);
