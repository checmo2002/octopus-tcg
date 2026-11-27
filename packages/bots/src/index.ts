import {
  apply,
  effectiveAtk,
  legalActions,
  makeRng,
  newGame,
  randomInt,
  type Action,
  type GameState,
  type MatchSetup,
  type PlayerId,
  type Ruleset,
  type Tier,
} from '@octopus/engine';

export interface Bot {
  name: string;
  choose(rs: Ruleset, state: GameState, legal: Action[], rng: { rng: number }): Action;
}

const TIER_ORDER: Tier[] = ['F', 'D', 'C', 'B', 'A', 'S', 'Ex'];

function pickCoreByTier(rs: Ruleset, state: GameState): Action {
  const options = state.players[state.active].coreChoice ?? [];
  let best = 0;
  options.forEach((id, i) => {
    if (TIER_ORDER.indexOf(rs.cards[id].tier) > TIER_ORDER.indexOf(rs.cards[options[best]].tier)) best = i;
  });
  return { type: 'chooseCore', index: best };
}

/** Bot ngẫu nhiên: đánh bất kỳ nước hợp lệ nào. Dùng để tìm lỗi engine và làm mốc thấp nhất. */
export const RandomBot: Bot = {
  name: 'random',
  choose(_rs, _state, legal, rng) {
    const others = legal.filter((a) => a.type !== 'endTurn');
    if (others.length === 0 || randomInt(rng, 10) === 0) return legal[legal.length - 1];
    return others[randomInt(rng, others.length)];
  },
};

/** Điểm bàn cờ nhìn từ phía người chơi `me`. */
export function evaluate(rs: Ruleset, state: GameState, me: PlayerId): number {
  if (state.phase === 'over') {
    if (state.winner === me) return 1e6;
    if (state.winner === 'draw') return 0;
    return -1e6;
  }
  const side = (pid: PlayerId) => {
    const p = state.players[pid];
    let s = p.lives * 1000 + p.cores.length * 25 + p.hand.length * 2;
    for (const l of p.legends) s += l.hp * 3 + effectiveAtk(rs, state, l) * 2;
    for (const d of p.drones) s += (effectiveAtk(rs, state, d) + d.hp) * 1.5 + 2;
    return s;
  };
  return side(me) - side((1 - me) as PlayerId);
}

/** Bot tham lam: mỗi nước chọn hành động làm bàn cờ tốt nhất ngay lập tức; không còn nước nào tốt hơn thì kết thúc lượt. */
export const GreedyBot: Bot = {
  name: 'greedy',
  choose(rs, state, legal) {
    if (state.phase === 'coreChoice') return pickCoreByTier(rs, state);
    const me = state.active;
    let best: Action = { type: 'endTurn' };
    let bestScore = evaluate(rs, state, me) + 0.5; // chỉ hành động nếu thực sự tốt hơn
    for (const a of legal) {
      if (a.type === 'endTurn') continue;
      const next = apply(rs, state, a, { validate: false });
      const score = evaluate(rs, next, me);
      if (score > bestScore) {
        bestScore = score;
        best = a;
      }
    }
    return best;
  },
};

export const BOTS: Record<string, Bot> = { random: RandomBot, greedy: GreedyBot };

export interface MatchResult {
  state: GameState;
  actions: Action[];
}

/** Cho hai bot đấu một trận. Có giới hạn số nước mỗi lượt để không bao giờ treo. */
export function playMatch(rs: Ruleset, setup: MatchSetup, bots: [Bot, Bot], botSeed: number): MatchResult {
  const rng = makeRng(botSeed);
  let state = newGame(rs, setup);
  const actions: Action[] = [];
  let actionsThisTurn = 0;
  let lastTurn = state.turnNumber;
  while (state.phase !== 'over') {
    const legal = legalActions(rs, state);
    let action = bots[state.active].choose(rs, state, legal, rng);
    if (actionsThisTurn > 200 && state.phase === 'main') action = { type: 'endTurn' };
    state = apply(rs, state, action, { validate: false });
    actions.push(action);
    if (state.turnNumber !== lastTurn) {
      lastTurn = state.turnNumber;
      actionsThisTurn = 0;
    } else actionsThisTurn++;
  }
  return { state, actions };
}
