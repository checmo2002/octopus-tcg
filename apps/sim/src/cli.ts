import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BOTS, playMatch } from '@octopus/bots';
import { defaultRuleset, getDeck, SAMPLE_DECKS } from '@octopus/cards';
import type { DeckList, Format, PlayerId } from '@octopus/engine';

const { values } = parseArgs({
  options: {
    games: { type: 'string', default: '40' },
    format: { type: 'string', default: 'bo3' },
    bot: { type: 'string', default: 'greedy' },
    decks: { type: 'string' },
    event: { type: 'string', default: 'random' },
    seed: { type: 'string', default: '1' },
    out: { type: 'string', default: 'out' },
    help: { type: 'boolean', short: 'h' },
  },
});

if (values.help) {
  console.log(`Mô phỏng cân bằng OctopusTCG

  pnpm sim [--games 40] [--format bo3|bo5|bo7] [--bot greedy|random]
           [--decks xk_ex,pd_noex,...] [--event random|none|ev_mua_neon] [--seed 1] [--out out]

Mỗi cặp bộ bài đấu --games trận, đổi lượt đi trước xen kẽ. Kết quả ghi ra thư mục --out.`);
  process.exit(0);
}

const rs = defaultRuleset();
const games = Number(values.games);
const format = values.format as Format;
const bot = BOTS[values.bot!];
if (!bot) throw new Error(`Không có bot "${values.bot}". Có: ${Object.keys(BOTS).join(', ')}`);
const decks: DeckList[] = values.decks ? values.decks.split(',').map(getDeck) : SAMPLE_DECKS;
const eventId = values.event === 'random' ? undefined : values.event === 'none' ? null : values.event;
const baseSeed = Number(values.seed);

interface DeckStat { wins: number; games: number }
const deckStats = new Map<string, DeckStat>();
const cardPlayed = new Map<string, { won: number; total: number }>();
const pairRows: string[] = ['deckA,deckB,games,winsA,winsB,draws,firstPlayerWins,avgTurns,turnLimitEnds'];
let totalGames = 0;
let firstWins = 0;
let decided = 0;
let totalTurns = 0;
let turnLimitEnds = 0;
const started = Date.now();

for (let i = 0; i < decks.length; i++) {
  for (let j = i; j < decks.length; j++) {
    const A = decks[i];
    const B = decks[j];
    let winsA = 0, winsB = 0, draws = 0, fpw = 0, turns = 0, tl = 0;
    for (let g = 0; g < games; g++) {
      const seed = baseSeed * 1_000_003 + i * 7919 + j * 104729 + g;
      const firstPlayer = (g % 2) as PlayerId;
      const { state } = playMatch(rs, { seed, format, decks: [A, B], eventId, firstPlayer }, [bot, bot], seed ^ 0x5bd1e995);
      turns += state.turnNumber;
      if (state.endReason === 'turnLimit') tl++;
      if (state.winner === 'draw' || state.winner === null) draws++;
      else {
        if (state.winner === 0) winsA++;
        else winsB++;
        if (state.winner === state.firstPlayer) fpw++;
        // Thống kê thẻ đã đánh ra (lưu ý: thiên lệch vì thẻ đắt thường chỉ kịp đánh trong trận đang thắng).
        for (const ev of state.log) {
          if (ev.t !== 'play') continue;
          const s = cardPlayed.get(ev.cardId) ?? { won: 0, total: 0 };
          s.total++;
          if (ev.player === state.winner) s.won++;
          cardPlayed.set(ev.cardId, s);
        }
      }
    }
    totalGames += games;
    firstWins += fpw;
    decided += games - draws;
    totalTurns += turns;
    turnLimitEnds += tl;
    if (A.id !== B.id) {
      for (const [d, w] of [[A, winsA], [B, winsB]] as const) {
        const s = deckStats.get(d.id) ?? { wins: 0, games: 0 };
        s.wins += w;
        s.games += games;
        deckStats.set(d.id, s);
      }
    }
    pairRows.push([A.id, B.id, games, winsA, winsB, draws, fpw, (turns / games).toFixed(1), tl].join(','));
  }
}

const pct = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) + '%' : '—');
console.log(`\nOctopusTCG — mô phỏng ${totalGames} trận ${format.toUpperCase()}, bot ${bot.name}, ${((Date.now() - started) / 1000).toFixed(1)} giây\n`);
console.log('Tỉ lệ thắng theo bộ bài (không tính trận gương):');
const deckRows = [...deckStats.entries()].sort((a, b) => b[1].wins / b[1].games - a[1].wins / a[1].games);
for (const [id, s] of deckRows) {
  const wr = s.wins / s.games;
  const flag = wr > 0.55 ? '  ▲ quá mạnh?' : wr < 0.45 ? '  ▼ quá yếu?' : '';
  console.log(`  ${id.padEnd(10)} ${pct(s.wins, s.games).padStart(6)}  (${s.games} trận)${flag}`);
}
console.log(`\nNgười đi trước thắng: ${pct(firstWins, decided)}  (mục tiêu 48–52%)`);
console.log(`Độ dài trung bình: ${(totalTurns / totalGames).toFixed(1)} lượt`);
console.log(`Kết thúc vì hết lượt: ${pct(turnLimitEnds, totalGames)}  (mục tiêu < 2%)`);

mkdirSync(values.out!, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
writeFileSync(`${values.out}/pairs-${stamp}.csv`, pairRows.join('\n') + '\n');
const cardRows = ['cardId,name,tier,timesPlayed,playedWinRate'];
for (const [id, s] of [...cardPlayed.entries()].sort((a, b) => b[1].total - a[1].total)) {
  cardRows.push([id, `"${rs.cards[id].name}"`, rs.cards[id].tier, s.total, (s.won / s.total).toFixed(3)].join(','));
}
writeFileSync(`${values.out}/cards-${stamp}.csv`, cardRows.join('\n') + '\n');
console.log(`\nĐã ghi: ${values.out}/pairs-${stamp}.csv, ${values.out}/cards-${stamp}.csv`);
