import type { Ruleset } from './engine.ts';
import type { DeckList } from './types.ts';

export interface DeckReport {
  deckId: string;
  budget: number;
  errors: string[];
}

/** Kiểm tra bộ bài theo luật: số lượng, giới hạn bản sao, Ngân sách Tier. */
export function validateDeck(rs: Ruleset, deck: DeckList): DeckReport {
  const cfg = rs.config;
  const errors: string[] = [];
  let budget = 0;
  const get = (id: string) => {
    const d = rs.cards[id];
    if (!d) errors.push(`Không có thẻ "${id}"`);
    return d;
  };

  if (deck.legends.length !== cfg.legendsPerDeck) errors.push(`Cần ${cfg.legendsPerDeck} Legend, đang có ${deck.legends.length}`);
  if (new Set(deck.legends).size !== deck.legends.length) errors.push('Legend bị trùng tên');
  let exCount = 0;
  for (const id of deck.legends) {
    const d = get(id);
    if (!d) continue;
    if (d.type !== 'legend') errors.push(`"${id}" không phải Legend`);
    if (d.tier === 'Ex') exCount++;
    budget += cfg.tierBudget[d.tier];
  }

  let mainCount = 0;
  for (const [id, n] of Object.entries(deck.main)) {
    const d = get(id);
    if (!d) continue;
    mainCount += n;
    if (!['drone', 'equipment', 'command'].includes(d.type)) errors.push(`"${id}" (${d.type}) không được nằm trong 40 thẻ chính`);
    if (d.token) errors.push(`"${id}" là token, không được cho vào bộ bài`);
    const max = Math.min(cfg.maxCopies, cfg.maxCopiesByTier[d.tier] ?? cfg.maxCopies);
    if (n > max) errors.push(`"${id}" có ${n} bản, tối đa ${max} (tier ${d.tier})`);
    if (d.tier === 'Ex') exCount += n;
    budget += cfg.tierBudget[d.tier] * n;
  }
  if (mainCount !== cfg.mainDeckSize) errors.push(`Cần ${cfg.mainDeckSize} thẻ chính, đang có ${mainCount}`);

  if (deck.cores.length !== cfg.coresPerDeck) errors.push(`Cần ${cfg.coresPerDeck} Lõi, đang có ${deck.cores.length}`);
  for (const id of deck.cores) {
    const d = get(id);
    if (!d) continue;
    if (d.type !== 'core') errors.push(`"${id}" không phải Lõi`);
    budget += cfg.tierBudget[d.tier];
  }

  if (exCount > 1) errors.push(`Tối đa 1 thẻ Ex mỗi bộ, đang có ${exCount}`);
  if (budget > cfg.deckBudget) errors.push(`Vượt Ngân sách Tier: ${budget}/${cfg.deckBudget}`);
  return { deckId: deck.id, budget, errors };
}
