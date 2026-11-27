import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { Worker } from 'node:worker_threads';
import { BOTS } from '@octopus/bots';
import { defaultRuleset, getDeck, SAMPLE_DECKS } from '@octopus/cards';
import type { Format, PlayerId } from '@octopus/engine';
import type { BatchResult, CardTally, GameRecord, Job, JobConfig } from './runner.ts';

const { values } = parseArgs({
  options: {
    games: { type: 'string', default: '40' },
    format: { type: 'string', default: 'bo3' },
    bot: { type: 'string', default: 'smart' },
    botA: { type: 'string' },
    botB: { type: 'string' },
    decks: { type: 'string' },
    event: { type: 'string', default: 'random' },
    seed: { type: 'string', default: '1' },
    workers: { type: 'string' },
    out: { type: 'string', default: 'out' },
    quiet: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h' },
  },
});

if (values.help) {
  console.log(`Mô phỏng cân bằng OctopusTCG

  pnpm sim [--games 40] [--format bo3|bo5|bo7] [--bot smart|greedy|random]
           [--botA smart --botB greedy] [--decks xk_ex,pd_noex,...]
           [--event random|none|ev_mua_neon] [--seed 1] [--workers 2] [--out out]

Mỗi cặp bộ bài (kể cả trận gương) đấu --games trận, đổi người đi trước xen kẽ.
Báo cáo so với ngưỡng cân bằng và ghi CSV/JSON vào --out.`);
  process.exit(0);
}

const cfg: JobConfig = {
  format: values.format as Format,
  botA: values.botA ?? values.bot!,
  botB: values.botB ?? values.bot!,
  event: values.event!,
};
for (const b of [cfg.botA, cfg.botB]) if (!BOTS[b]) throw new Error(`Không có bot "${b}". Có: ${Object.keys(BOTS).join(', ')}`);
const deckIds = values.decks ? values.decks.split(',') : SAMPLE_DECKS.map((d) => d.id);
const games = Number(values.games);
const baseSeed = Number(values.seed);

const jobs: Job[] = [];
for (let i = 0; i < deckIds.length; i++) {
  for (let j = i; j < deckIds.length; j++) {
    for (let g = 0; g < games; g++) {
      jobs.push({ deckA: deckIds[i], deckB: deckIds[j], seed: baseSeed * 1_000_003 + i * 7919 + j * 104729 + g, firstPlayer: (g % 2) as PlayerId });
    }
  }
}

const nWorkers = Math.max(1, Math.min(Number(values.workers ?? availableParallelism()), jobs.length));
const started = Date.now();
const chunks: Job[][] = Array.from({ length: nWorkers }, () => []);
jobs.forEach((j, i) => chunks[i % nWorkers].push(j));

const results = await Promise.all(
  chunks.map(
    (chunk) =>
      new Promise<BatchResult>((resolve, reject) => {
        const w = new Worker(new URL('./worker.ts', import.meta.url), { workerData: { jobs: chunk, cfg }, execArgv: ['--import', 'tsx'] });
        w.once('message', resolve);
        w.once('error', reject);
      }),
  ),
);

const all: GameRecord[] = results.flatMap((r) => r.games);
const cards: Record<string, CardTally> = {};
for (const r of results) {
  for (const [id, t] of Object.entries(r.cards)) {
    const c = (cards[id] ??= { drawnGames: 0, drawnWins: 0, notDrawnGames: 0, notDrawnWins: 0, played: 0, playedWins: 0 });
    for (const k of Object.keys(t) as (keyof CardTally)[]) c[k] += t[k];
  }
}

// ===== Tổng hợp =====
const rs = defaultRuleset();
const proto = (deckId: string) => getDeck(deckId).protocol;
const isEx = (deckId: string) => deckId.endsWith('_ex');
const pct = (x: number) => (100 * x).toFixed(1) + '%';

const decided = all.filter((g) => g.w !== -1);
const firstWr = decided.filter((g) => g.w === g.fp).length / Math.max(1, decided.length);
const tlRate = all.filter((g) => g.tl).length / all.length;
const avgTurns = all.reduce((s, g) => s + g.turns, 0) / all.length;

type WL = { w: number; n: number };
const add = (m: Map<string, WL>, k: string, won: boolean, weight = 1) => {
  const e = m.get(k) ?? { w: 0, n: 0 };
  e.n += weight;
  if (won) e.w += weight;
  m.set(k, e);
};
const deckWr = new Map<string, WL>();
const protoWr = new Map<string, WL>();
const pairWr = new Map<string, WL>(); // "P1>P2" từ phía P1
const exVsNoEx = new Map<string, WL>();
for (const g of all) {
  if (g.a === g.b) continue;
  const draw = g.w === -1;
  add(deckWr, g.a, g.w === 0, 1);
  add(deckWr, g.b, g.w === 1, 1);
  const pa = proto(g.a), pb = proto(g.b);
  if (pa !== pb) {
    add(protoWr, pa, g.w === 0);
    add(protoWr, pb, g.w === 1);
    add(pairWr, `${pa}>${pb}`, g.w === 0);
    add(pairWr, `${pb}>${pa}`, g.w === 1);
  } else if (isEx(g.a) !== isEx(g.b)) {
    const exSide = isEx(g.a) ? 0 : 1;
    add(exVsNoEx, pa, g.w === exSide);
  }
  void draw;
}

const lines: string[] = [];
const log = (s = '') => lines.push(s);
log(`OctopusTCG — ${all.length} trận ${cfg.format.toUpperCase()}, bot ${cfg.botA}${cfg.botB !== cfg.botA ? ' vs ' + cfg.botB : ''}, ${nWorkers} luồng, ${((Date.now() - started) / 1000).toFixed(1)} giây`);
log();
log('Tỉ lệ thắng theo Giao thức (không tính trận cùng Giao thức) — mục tiêu 45–55%:');
const protoRows = [...protoWr.entries()].sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n);
for (const [p, e] of protoRows) {
  const wr = e.w / e.n;
  log(`  ${p.padEnd(9)} ${pct(wr).padStart(6)}  ${wr > 0.55 ? '▲ quá mạnh' : wr < 0.45 ? '▼ quá yếu' : 'OK'}`);
}
log();
log('Tỉ lệ thắng theo bộ bài:');
for (const [d, e] of [...deckWr.entries()].sort((a, b) => b[1].w / b[1].n - a[1].w / a[1].n)) log(`  ${d.padEnd(9)} ${pct(e.w / e.n).padStart(6)}`);
log();
log('Bộ có Ex đấu bộ không Ex cùng Giao thức — mục tiêu: Ex thắng >50% nhưng ≤58%:');
for (const [p, e] of exVsNoEx) {
  const wr = e.w / e.n;
  log(`  ${p.padEnd(9)} ${pct(wr).padStart(6)}  ${wr > 0.58 ? '▲ Ex quá mạnh' : wr <= 0.5 ? '▼ Ex chưa mạnh hơn' : 'OK'}`);
}
log();
const pairs = [...pairWr.entries()].map(([k, e]) => [k, e.w / e.n] as const).sort((a, b) => b[1] - a[1]);
const badPairs = pairs.filter(([, wr]) => wr > 0.65);
log(`Cặp đấu lệch nhất — mục tiêu 35–65%: ${pairs.slice(0, 3).map(([k, wr]) => `${k} ${pct(wr)}`).join(', ')}`);
log();
if (cfg.botA !== cfg.botB) {
  const aWins = decided.filter((g) => g.w === 0).length;
  log(`Bot ${cfg.botA} (luôn cầm bộ bên trái) thắng bot ${cfg.botB}: ${pct(aWins / Math.max(1, decided.length))}`);
}
log(`Người đi trước thắng: ${pct(firstWr)}  (mục tiêu 48–52%)`);
log(`Kết thúc vì hết lượt: ${pct(tlRate)}  (mục tiêu < 2%)`);
log(`Độ dài trung bình: ${avgTurns.toFixed(1)} lượt`);

const flagged = Object.entries(cards)
  .filter(([, t]) => t.drawnGames >= 100 && t.notDrawnGames >= 100)
  .map(([id, t]) => [id, t.drawnWins / t.drawnGames - t.notDrawnWins / t.notDrawnGames] as const)
  .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
log();
log('Thẻ tác động mạnh nhất (tỉ lệ thắng khi rút được − khi không rút được; |chênh| > 3% là đáng xem):');
for (const [id, diff] of flagged.slice(0, 10)) log(`  ${(diff >= 0 ? '+' : '') + (100 * diff).toFixed(1)}%  ${id} (${rs.cards[id].name}, ${rs.cards[id].tier})`);

const protoOk = protoRows.every(([, e]) => e.w / e.n >= 0.45 && e.w / e.n <= 0.55);
const exOk = [...exVsNoEx.values()].every((e) => e.w / e.n > 0.5 && e.w / e.n <= 0.58);
const checks = {
  protocols: protoOk,
  pairs: badPairs.length === 0,
  exVsNoEx: exOk,
  firstPlayer: firstWr >= 0.48 && firstWr <= 0.52,
  turnLimit: tlRate < 0.02,
};
log();
log(`ĐẠT NGƯỠNG: ${Object.entries(checks).map(([k, v]) => `${k} ${v ? '✓' : '✗'}`).join('  ')}`);

const report = lines.join('\n');
if (!values.quiet) console.log('\n' + report);

mkdirSync(values.out!, { recursive: true });
const summary = {
  config: { ...cfg, games, decks: deckIds, seed: baseSeed, total: all.length },
  firstPlayerWinRate: firstWr,
  turnLimitRate: tlRate,
  avgTurns,
  protocols: Object.fromEntries(protoRows.map(([p, e]) => [p, e.w / e.n])),
  decks: Object.fromEntries([...deckWr.entries()].map(([d, e]) => [d, e.w / e.n])),
  exVsNoEx: Object.fromEntries([...exVsNoEx.entries()].map(([p, e]) => [p, e.w / e.n])),
  pairs: Object.fromEntries(pairs),
  cardImpact: Object.fromEntries(flagged),
  checks,
};
writeFileSync(`${values.out}/summary-latest.json`, JSON.stringify(summary, null, 2));
writeFileSync(`${values.out}/report-latest.txt`, report + '\n');
const cardRows = ['cardId,name,tier,drawnGames,drawnWinRate,notDrawnWinRate,impact,timesPlayed,playedWinRate'];
for (const [id, t] of Object.entries(cards).sort()) {
  const d = t.drawnGames ? t.drawnWins / t.drawnGames : NaN;
  const nd = t.notDrawnGames ? t.notDrawnWins / t.notDrawnGames : NaN;
  cardRows.push([id, `"${rs.cards[id].name}"`, rs.cards[id].tier, t.drawnGames, d.toFixed(3), nd.toFixed(3), (d - nd).toFixed(3), t.played, t.played ? (t.playedWins / t.played).toFixed(3) : ''].join(','));
}
writeFileSync(`${values.out}/cards-latest.csv`, cardRows.join('\n') + '\n');
