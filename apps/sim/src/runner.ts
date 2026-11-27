import { BOTS, playMatch } from '@octopus/bots';
import { defaultRuleset, getDeck } from '@octopus/cards';
import type { Format, PlayerId } from '@octopus/engine';

export interface Job {
  deckA: string;
  deckB: string;
  seed: number;
  firstPlayer: PlayerId;
}

export interface JobConfig {
  format: Format;
  botA: string;
  botB: string;
  event: string; // 'random' | 'none' | id
}

export interface CardTally {
  drawnGames: number;
  drawnWins: number;
  notDrawnGames: number;
  notDrawnWins: number;
  played: number;
  playedWins: number;
}

export interface GameRecord {
  a: string;
  b: string;
  w: 0 | 1 | -1; // -1 = hòa
  fp: PlayerId;
  turns: number;
  tl: boolean;
  ev: string | null;
}

export interface BatchResult {
  games: GameRecord[];
  cards: Record<string, CardTally>;
}

export function runJobs(jobs: Job[], cfg: JobConfig): BatchResult {
  const rs = defaultRuleset();
  const bots = [BOTS[cfg.botA], BOTS[cfg.botB]] as const;
  const eventId = cfg.event === 'random' ? undefined : cfg.event === 'none' ? null : cfg.event;
  const games: GameRecord[] = [];
  const cards: Record<string, CardTally> = {};
  const tally = (id: string) => (cards[id] ??= { drawnGames: 0, drawnWins: 0, notDrawnGames: 0, notDrawnWins: 0, played: 0, playedWins: 0 });

  for (const job of jobs) {
    const decks = [getDeck(job.deckA), getDeck(job.deckB)] as const;
    const { state } = playMatch(rs, { seed: job.seed, format: cfg.format, decks: [decks[0], decks[1]], eventId, firstPlayer: job.firstPlayer }, [bots[0], bots[1]], job.seed ^ 0x5bd1e995);
    const w: 0 | 1 | -1 = state.winner === 0 ? 0 : state.winner === 1 ? 1 : -1;
    games.push({ a: job.deckA, b: job.deckB, w, fp: state.firstPlayer, turns: state.turnNumber, tl: state.endReason === 'turnLimit', ev: state.eventId });
    if (w === -1) continue;

    for (const pid of [0, 1] as PlayerId[]) {
      const drawn = new Set<string>();
      for (const e of state.log) {
        if (e.t === 'draw' && e.player === pid) drawn.add(e.cardId);
        if (e.t === 'play' && e.player === pid) {
          const t = tally(e.cardId);
          t.played++;
          if (w === pid) t.playedWins++;
        }
      }
      for (const id of Object.keys(decks[pid].main)) {
        const t = tally(id);
        if (drawn.has(id)) {
          t.drawnGames++;
          if (w === pid) t.drawnWins++;
        } else {
          t.notDrawnGames++;
          if (w === pid) t.notDrawnWins++;
        }
      }
    }
  }
  return { games, cards };
}
