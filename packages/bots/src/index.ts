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
      const next = apply(rs, state, a, { validate: false, lookahead: true });
      const score = evaluate(rs, next, me);
      if (score > bestScore) {
        bestScore = score;
        best = a;
      }
    }
    return best;
  },
};

/**
 * Điểm bàn cờ "khôn" hơn: tính cả giá trị dài hạn (thẻ có hiệu ứng mỗi lượt, giảm giá Trang bị, chiếm Drone),
 * Tuyến Drone che chắn và mối đe dọa đối thủ có thể gây lên Legend ở lượt sau.
 */
export function evaluateSmart(rs: Ruleset, state: GameState, me: PlayerId): number {
  if (state.phase === 'over') {
    if (state.winner === me) return 1e6;
    if (state.winner === 'draw') return 0;
    return -1e6;
  }
  const side = (pid: PlayerId) => {
    const p = state.players[pid];
    const opp = state.players[1 - pid];
    let s = p.lives * 400 + p.cores.length * 30 + Math.min(p.hand.length, 6) * 4 + p.legendQueue.length * 10;
    for (const l of p.legends) {
      const d = rs.cards[l.cardId];
      const kw = d.keywords ?? [];
      s += Math.min(l.hp, 30) * 4 + effectiveAtk(rs, state, l) * 3 + l.equipment.length * 2;
      if ((d.effects ?? []).some((e) => e.trigger === 'onTurnStart')) s += 12;
      if (kw.includes('equipDiscount')) s += 4;
      if (kw.includes('hijack')) s += 6;
      if (l.exposed) s -= l.hp * 1.5;
      // Legend còn ít Thủ gần như sắp mất một Mạng.
      if (l.hp <= 4) s -= 60;
    }
    for (const d of p.drones) {
      s += (effectiveAtk(rs, state, d) * 1.5 + d.hp) * 1.6 + 4;
      if (rs.cards[d.cardId].link) s += 3;
    }
    // Đe dọa: nếu Tuyến Drone trống, toàn bộ Công của đối thủ có thể dồn vào Legend ở lượt sau.
    if (p.legends.length > 0) {
      let threat = 0;
      for (const u of [...opp.legends, ...opp.drones]) {
        const kw = rs.cards[u.cardId].keywords ?? [];
        if (kw.includes('cannotAttack')) continue;
        if (p.drones.length === 0 || kw.includes('bypassDrones')) threat += effectiveAtk(rs, state, u);
      }
      const weakest = Math.min(...p.legends.map((l) => l.hp));
      s -= threat * 1.5;
      if (threat >= weakest) s -= 80;
    }
    return s;
  };
  return side(me) - side((1 - me) as PlayerId);
}

/** Bot khôn: như bot tham lam nhưng dùng điểm bàn cờ dài hạn và biết chọn Lõi theo tình huống. */
export const SmartBot: Bot = {
  name: 'smart',
  choose(rs, state, legal) {
    const me = state.active;
    if (state.phase === 'coreChoice') {
      let best = 0;
      let bestScore = -Infinity;
      legal.forEach((a, i) => {
        const score = evaluateSmart(rs, apply(rs, state, a, { validate: false, lookahead: true }), me) + TIER_ORDER.indexOf(rs.cards[(state.players[me].coreChoice ?? [])[i]].tier) * 5;
        if (score > bestScore) {
          bestScore = score;
          best = i;
        }
      });
      return legal[best];
    }
    let best: Action = { type: 'endTurn' };
    let bestScore = evaluateSmart(rs, state, me) + 0.5;
    for (const a of legal) {
      if (a.type === 'endTurn') continue;
      const score = evaluateSmart(rs, apply(rs, state, a, { validate: false, lookahead: true }), me);
      if (score > bestScore) {
        bestScore = score;
        best = a;
      }
    }
    return best;
  },
};

/** Chơi tiếp bằng SmartBot cho đến khi hết lượt của `me`, trả về trạng thái lúc đó. */
function rolloutTurn(rs: Ruleset, state: GameState, me: PlayerId, maxSteps = 25): GameState {
  let s = state;
  for (let i = 0; i < maxSteps && s.phase !== 'over' && s.active === me; i++) {
    const legal = legalActions(rs, s);
    const a = SmartBot.choose(rs, s, legal, { rng: 0 });
    s = apply(rs, s, a, { validate: false, lookahead: true });
    if (a.type === 'endTurn') break;
  }
  if (s.active === me && s.phase !== 'over') s = apply(rs, s, { type: 'endTurn' }, { validate: false, lookahead: true });
  return s;
}

/**
 * Bot nhìn trước: lấy vài nước triển vọng nhất, với mỗi nước chơi thử hết lượt (theo SmartBot),
 * rồi chấm bàn cờ lúc đối thủ bắt đầu lượt. Chậm hơn SmartBot ~10 lần nhưng biết xếp thứ tự nước đi.
 */
export function makeLookaheadBot(topK = 3): Bot {
  return {
    name: `lookahead${topK}`,
    choose(rs, state, legal, rng) {
      if (state.phase === 'coreChoice') return SmartBot.choose(rs, state, legal, rng);
      const me = state.active;
      const scored = legal
        .filter((a) => a.type !== 'endTurn')
        .map((a) => {
          const next = apply(rs, state, a, { validate: false, lookahead: true });
          return { a, next, score: evaluateSmart(rs, next, me) };
        })
        .sort((x, y) => y.score - x.score)
        .slice(0, topK);
      let best: Action = { type: 'endTurn' };
      let bestScore = evaluateSmart(rs, rolloutTurn(rs, state, me, 0), me);
      for (const c of scored) {
        const end = c.next.phase === 'over' ? c.next : rolloutTurn(rs, c.next, me);
        const score = evaluateSmart(rs, end, me);
        if (score > bestScore) {
          bestScore = score;
          best = c.a;
        }
      }
      return best;
    },
  };
}

export const LookaheadBot = makeLookaheadBot(3);

export const BOTS: Record<string, Bot> = { random: RandomBot, greedy: GreedyBot, smart: SmartBot, lookahead: LookaheadBot };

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
