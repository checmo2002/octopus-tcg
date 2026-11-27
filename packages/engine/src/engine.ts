import { DEFAULT_CONFIG, type RulesConfig } from './config.ts';
import { randomInt, shuffle } from './rng.ts';
import type {
  Action,
  CardDef,
  DeckList,
  Format,
  GameState,
  Keyword,
  Op,
  PlayerId,
  PlayerState,
  RuleMods,
  TargetSel,
  Trigger,
  Unit,
} from './types.ts';

// =====================================================================
// Ruleset: định nghĩa thẻ + núm vặn luật
// =====================================================================

export interface Ruleset {
  cards: Record<string, CardDef>;
  config: RulesConfig;
  eventIds: string[];
}

export function createRuleset(cards: CardDef[], config: RulesConfig = DEFAULT_CONFIG): Ruleset {
  const map: Record<string, CardDef> = {};
  for (const c of cards) {
    if (map[c.id]) throw new Error(`Trùng id thẻ: ${c.id}`);
    map[c.id] = c;
  }
  return { cards: map, config, eventIds: cards.filter((c) => c.type === 'event').map((c) => c.id) };
}

function def(rs: Ruleset, id: string): CardDef {
  const d = rs.cards[id];
  if (!d) throw new Error(`Không có thẻ: ${id}`);
  return d;
}

// =====================================================================
// Tạo trận
// =====================================================================

export interface MatchSetup {
  seed: number;
  format: Format;
  decks: [DeckList, DeckList];
  /** Thứ tự Legend ra sân của mỗi người; mặc định lấy theo bộ bài. */
  legendOrder?: [string[], string[]];
  /** undefined = lật ngẫu nhiên 1 Biến cố; null = không có Biến cố. */
  eventId?: string | null;
  firstPlayer?: PlayerId;
}

function baseMods(): PlayerState['mods'] {
  return { legendHpBonus: 0, legendAtkBonus: 0, nguonMaxBonus: 0, equipDiscount: 0, commandDiscount: 0 };
}

function addMods(target: PlayerState['mods'], m: RuleMods | undefined): void {
  if (!m) return;
  for (const [k, v] of Object.entries(m) as [keyof RuleMods, number | boolean][]) {
    if (typeof v === 'number') {
      (target as unknown as Record<string, unknown>)[k] = ((target[k] as number | undefined) ?? 0) + v;
    } else if (typeof v === 'boolean') {
      (target as unknown as Record<string, unknown>)[k] = v;
    }
  }
}

export function newGame(rs: Ruleset, setup: MatchSetup): GameState {
  const cfg = rs.config;
  const n = cfg.legendsByFormat[setup.format];
  const state: GameState = {
    seed: setup.seed,
    rng: setup.seed | 0,
    format: setup.format,
    turnNumber: 0,
    active: 0,
    firstPlayer: 0,
    phase: 'main',
    winner: null,
    eventId: null,
    players: [null as unknown as PlayerState, null as unknown as PlayerState],
    nextUid: 1,
    log: [],
  };

  for (const pid of [0, 1] as PlayerId[]) {
    const deck = setup.decks[pid];
    const cards: string[] = [];
    for (const [id, count] of Object.entries(deck.main)) for (let i = 0; i < count; i++) cards.push(id);
    shuffle(state, cards);
    const order = [...(setup.legendOrder?.[pid] ?? deck.legends)].slice(0, n);
    if (order.length < n) throw new Error(`Bộ ${deck.id} thiếu Legend cho ${setup.format}`);
    // Legend có "notFirstLegend" không được ra đầu tiên.
    if (def(rs, order[0]).keywords?.includes('notFirstLegend')) {
      const swap = order.findIndex((id) => !def(rs, id).keywords?.includes('notFirstLegend'));
      if (swap < 0) throw new Error(`Bộ ${deck.id}: không có Legend nào được ra đầu tiên`);
      [order[0], order[swap]] = [order[swap], order[0]];
    }
    state.players[pid] = {
      id: pid,
      deckId: deck.id,
      deck: cards,
      hand: [],
      discard: [],
      legendQueue: order,
      legends: [],
      drones: [],
      lives: n,
      legendsDeployed: 0,
      nguon: 0,
      nguonMax: 0,
      turnsTaken: 0,
      corePile: shuffle(state, [...deck.cores]),
      cores: [],
      coreChoice: null,
      fatigue: 0,
      mods: baseMods(),
      reviveUsed: false,
      droneDiedThisTurn: false,
      hijackUsedThisTurn: false,
    };
  }

  if (setup.eventId === undefined) {
    state.eventId = rs.eventIds.length ? rs.eventIds[randomInt(state, rs.eventIds.length)] : null;
  } else {
    state.eventId = setup.eventId;
  }
  if (state.eventId) for (const p of state.players) addMods(p.mods, def(rs, state.eventId).mods);

  state.firstPlayer = setup.firstPlayer ?? (randomInt(state, 2) as PlayerId);
  for (const p of state.players) {
    draw(rs, state, p.id, cfg.startingHand + (p.id === state.firstPlayer ? 0 : cfg.secondPlayerExtraCards));
  }
  startTurn(rs, state, state.firstPlayer);
  return state;
}

// =====================================================================
// Tiện ích về đơn vị
// =====================================================================

export function allUnits(state: GameState): Unit[] {
  return state.players.flatMap((p) => [...p.legends, ...p.drones]);
}

export function findUnit(state: GameState, uid: string): Unit | undefined {
  return allUnits(state).find((u) => u.uid === uid);
}

export function unitKeywords(rs: Ruleset, u: Unit): Set<Keyword> {
  const s = new Set<Keyword>(def(rs, u.cardId).keywords ?? []);
  for (const e of u.equipment) for (const k of def(rs, e).grantKeywords ?? []) s.add(k);
  return s;
}

function unitEffects(rs: Ruleset, u: Unit, trigger: Trigger): Op[][] {
  const out: Op[][] = [];
  for (const e of def(rs, u.cardId).effects ?? []) if (e.trigger === trigger) out.push(e.ops);
  for (const eq of u.equipment) for (const e of def(rs, eq).grantEffects ?? []) if (e.trigger === trigger) out.push(e.ops);
  return out;
}

/** Công thực tế: chỉ số gốc + Drone "Liên kết với" Legend này. */
export function effectiveAtk(rs: Ruleset, state: GameState, u: Unit): number {
  let atk = u.atk;
  if (u.isLegend) {
    for (const d of state.players[u.controller].drones) {
      const link = def(rs, d.cardId).link;
      if (link && link.legendId === u.cardId) atk += link.atk;
    }
  }
  return Math.max(0, atk);
}

function droneSlots(rs: Ruleset, p: PlayerState): number {
  return rs.config.droneSlots + (p.mods.droneSlotBonus ?? 0);
}

function equipSlots(rs: Ruleset, p: PlayerState, u: Unit): number {
  if (u.isLegend && p.mods.legendEquipSlots) return Math.max(rs.config.equipSlotsPerUnit, p.mods.legendEquipSlots);
  return rs.config.equipSlotsPerUnit;
}

export function cardCost(rs: Ruleset, state: GameState, pid: PlayerId, cardId: string): number {
  const d = def(rs, cardId);
  const p = state.players[pid];
  let cost = d.cost ?? 0;
  if (d.type === 'equipment') {
    let disc = p.mods.equipDiscount;
    if ([...p.legends, ...p.drones].some((u) => unitKeywords(rs, u).has('equipDiscount'))) disc += 1;
    cost = Math.max(1, cost - disc);
  }
  if (d.type === 'command') cost = Math.max(0, cost - p.mods.commandDiscount);
  return cost;
}

function newUnit(rs: Ruleset, state: GameState, owner: PlayerId, cardId: string, isLegend: boolean): Unit {
  const d = def(rs, cardId);
  const p = state.players[owner];
  let atk = d.atk ?? 0;
  let hp = d.hp ?? 1;
  if (isLegend) {
    atk += p.mods.legendAtkBonus;
    hp += p.mods.legendHpBonus;
  } else {
    hp += p.mods.droneHpBonus ?? 0;
    if ((d.tier === 'F' || d.tier === 'D') && p.mods.lowTierDroneBonus) {
      atk += p.mods.lowTierDroneBonus;
      hp += p.mods.lowTierDroneBonus;
    }
  }
  hp = Math.max(1, hp);
  return {
    uid: `u${state.nextUid++}`,
    cardId,
    owner,
    controller: owner,
    isLegend,
    atk,
    hp,
    maxHp: hp,
    ready: true,
    enteredOnTurn: state.turnNumber,
    equipment: [],
    exposed: false,
    shielded: false,
  };
}

// =====================================================================
// Lượt chơi
// =====================================================================

function draw(rs: Ruleset, state: GameState, pid: PlayerId, count: number): void {
  const p = state.players[pid];
  for (let i = 0; i < count; i++) {
    const card = p.deck.pop();
    if (card === undefined) {
      // TẠM: hết bài → mọi Legend của người đó mất sát thương tăng dần.
      p.fatigue += 1;
      state.log.push({ t: 'fatigue', player: pid, amount: p.fatigue });
      for (const l of p.legends) dealDamage(rs, state, l, p.fatigue);
      continue;
    }
    p.hand.push(card);
    state.log.push({ t: 'draw', player: pid, cardId: card });
  }
}

function deployLegend(rs: Ruleset, state: GameState, pid: PlayerId): void {
  const p = state.players[pid];
  const cardId = p.legendQueue.shift();
  if (!cardId) return;
  const u = newUnit(rs, state, pid, cardId, true);
  p.legends.push(u);
  p.legendsDeployed += 1;
  state.log.push({ t: 'legendDeploy', player: pid, uid: u.uid, cardId });
}

function startTurn(rs: Ruleset, state: GameState, pid: PlayerId): void {
  const cfg = rs.config;
  state.turnNumber += 1;
  state.active = pid;
  state.phase = 'main';
  const p = state.players[pid];
  p.turnsTaken += 1;
  state.log.push({ t: 'turnStart', player: pid, turn: state.turnNumber });

  for (const pl of state.players) pl.droneDiedThisTurn = false;
  p.hijackUsedThisTurn = false;
  for (const u of [...p.legends, ...p.drones]) {
    u.ready = true;
    u.exposed = false;
    u.shielded = false;
  }

  const cap = cfg.maxNguon + p.mods.nguonMaxBonus;
  p.nguonMax = Math.min(cap, cfg.startNguon + p.turnsTaken - 1 + p.mods.nguonMaxBonus);
  p.nguon = p.nguonMax;

  const skipDraw = pid === state.firstPlayer && p.turnsTaken === 1;
  if (!skipDraw) draw(rs, state, pid, 1);
  if (cfg.suddenDeathFromTurn > 0 && state.turnNumber >= cfg.suddenDeathFromTurn) {
    const dmg = 1 + Math.floor((state.turnNumber - cfg.suddenDeathFromTurn) / 4);
    for (const l of p.legends) dealDamage(rs, state, l, dmg, true);
  }
  cleanup(rs, state);
  if (isOver(state)) return;

  // Legend ra sân theo giai đoạn, hoặc ra sớm nếu sân trống Legend.
  while (
    p.legendQueue.length > 0 &&
    (p.turnsTaken >= (cfg.legendTurns[p.legendsDeployed] ?? Infinity) || p.legends.length === 0)
  ) {
    deployLegend(rs, state, pid);
  }

  for (const u of [...p.legends, ...p.drones]) {
    for (const ops of unitEffects(rs, u, 'onTurnStart')) runOps(rs, state, ops, { pid, self: u });
  }
  cleanup(rs, state);
  if (isOver(state)) return;

  if (cfg.coreTurns.includes(p.turnsTaken) && p.cores.length < cfg.maxCores && p.corePile.length > 0) {
    const opp = state.players[1 - pid];
    const count = p.lives < opp.lives ? cfg.coreOfferBehind : cfg.coreOffer;
    p.coreChoice = p.corePile.splice(0, count);
    state.phase = 'coreChoice';
    state.log.push({ t: 'coreOffer', player: pid, options: [...p.coreChoice] });
  }
}

function endTurn(rs: Ruleset, state: GameState): void {
  const pid = state.active;
  const p = state.players[pid];

  // Biến cố "Nước Dâng": cuối mỗi lượt mọi thẻ trên sân mất 1 Thủ.
  if (p.mods.floodFromTurn && state.turnNumber >= p.mods.floodFromTurn) {
    for (const u of allUnits(state)) dealDamage(rs, state, u, 1, true);
    cleanup(rs, state);
    if (isOver(state)) return;
  }

  // Trả Drone bị code34 chiếm về chủ.
  for (const d of [...p.drones]) {
    if (d.hijackedUntilEnd) {
      p.drones = p.drones.filter((x) => x.uid !== d.uid);
      d.controller = d.owner;
      d.hijackedUntilEnd = false;
      state.players[d.owner].drones.push(d);
    }
  }

  while (p.hand.length > rs.config.handLimit) p.discard.push(p.hand.pop()!);

  if (state.turnNumber >= rs.config.turnLimit) {
    endByTurnLimit(rs, state);
    return;
  }
  startTurn(rs, state, (1 - pid) as PlayerId);
}

function endByTurnLimit(rs: Ruleset, state: GameState): void {
  const [a, b] = state.players;
  const hp = (p: PlayerState) => p.legends.reduce((s, l) => s + l.hp, 0);
  let winner: PlayerId | 'draw' = 'draw';
  if (a.lives !== b.lives) winner = a.lives > b.lives ? 0 : 1;
  else if (hp(a) !== hp(b)) winner = hp(a) > hp(b) ? 0 : 1;
  finish(state, winner, 'turnLimit');
}

function isOver(state: GameState): boolean {
  return state.phase === 'over';
}

function finish(state: GameState, winner: PlayerId | 'draw', reason: 'lives' | 'turnLimit'): void {
  state.phase = 'over';
  state.winner = winner;
  state.endReason = reason;
  state.log.push({ t: 'gameOver', winner, reason });
}

// =====================================================================
// Sát thương, cái chết, hiệu ứng
// =====================================================================

function dealDamage(rs: Ruleset, state: GameState, u: Unit, amount: number, raw = false): number {
  if (amount <= 0 || u.hp <= 0) return 0;
  let dmg = amount;
  if (!raw && u.exposed) dmg *= 2;
  u.hp -= dmg;
  if (u.shielded && u.hp < 1) u.hp = 1;
  state.log.push({ t: 'damage', uid: u.uid, amount: dmg });
  return dmg;
}

/** Dọn các thẻ hết Thủ. Lặp đến khi ổn định vì cái chết có thể gây thêm sát thương. */
function cleanup(rs: Ruleset, state: GameState): void {
  for (let guard = 0; guard < 50; guard++) {
    const dead = allUnits(state).filter((u) => u.hp <= 0);
    if (dead.length === 0) break;
    for (const u of dead) killUnit(rs, state, u);
  }
  const lost = state.players.filter((p) => p.lives <= 0);
  if (state.phase !== 'over' && lost.length > 0) {
    finish(state, lost.length === 2 ? 'draw' : ((1 - lost[0].id) as PlayerId), 'lives');
  }
}

function killUnit(rs: Ruleset, state: GameState, u: Unit): void {
  const owner = state.players[u.owner];
  const ctrl = state.players[u.controller];

  if (u.isLegend && owner.mods.reviveLegendOnce && !owner.reviveUsed) {
    owner.reviveUsed = true;
    u.hp = Math.min(3, u.maxHp);
    state.log.push({ t: 'revive', uid: u.uid });
    return;
  }

  ctrl.legends = ctrl.legends.filter((x) => x.uid !== u.uid);
  ctrl.drones = ctrl.drones.filter((x) => x.uid !== u.uid);
  owner.discard.push(...u.equipment);
  if (!def(rs, u.cardId).token) owner.discard.push(u.cardId);
  state.log.push({ t: 'death', uid: u.uid, cardId: u.cardId, owner: u.owner });

  for (const ops of unitEffects(rs, u, 'onDeath')) runOps(rs, state, ops, { pid: u.owner, self: u });

  if (u.isLegend) {
    owner.lives -= 1;
    state.log.push({ t: 'lifeLost', player: owner.id, livesLeft: owner.lives });
    if (owner.lives > 0) draw(rs, state, owner.id, rs.config.drawOnLegendLoss);
  } else {
    if (owner.mods.drawOnFirstDroneDeath && !owner.droneDiedThisTurn) draw(rs, state, owner.id, 1);
    owner.droneDiedThisTurn = true;
  }
}

interface OpCtx {
  pid: PlayerId;
  self?: Unit;
  caster?: Unit;
  chosen?: Unit;
}

function resolveTargets(state: GameState, sel: TargetSel, ctx: OpCtx): Unit[] {
  const me = state.players[ctx.pid];
  const opp = state.players[1 - ctx.pid];
  switch (sel) {
    case 'chosen':
      return ctx.chosen ? [ctx.chosen] : [];
    case 'self':
      return ctx.self ? [ctx.self] : [];
    case 'caster':
      return ctx.caster ? [ctx.caster] : [];
    case 'allyLegends':
      return [...me.legends];
    case 'allyDrones':
      return [...me.drones];
    case 'enemyDrones':
      return [...opp.drones];
    case 'enemyLegends':
      return [...opp.legends];
    case 'allEnemies':
      return [...opp.legends, ...opp.drones];
  }
}

function runOps(rs: Ruleset, state: GameState, ops: Op[], ctx: OpCtx): void {
  const p = state.players[ctx.pid];
  for (const op of ops) {
    switch (op.op) {
      case 'damage':
        for (const u of resolveTargets(state, op.target, ctx)) dealDamage(rs, state, u, op.amount);
        break;
      case 'heal':
        for (const u of resolveTargets(state, op.target, ctx)) u.hp = Math.min(u.maxHp, u.hp + op.amount);
        break;
      case 'buff':
        for (const u of resolveTargets(state, op.target, ctx)) {
          u.atk += op.atk ?? 0;
          u.hp += op.hp ?? 0;
          u.maxHp += op.hp ?? 0;
        }
        break;
      case 'summon':
        for (let i = 0; i < op.count; i++) {
          if (p.drones.length >= droneSlots(rs, p)) break;
          const u = newUnit(rs, state, ctx.pid, op.token, false);
          u.shielded = hasFieldKeyword(rs, p, 'shieldNewDrones');
          p.drones.push(u);
          state.log.push({ t: 'summon', player: ctx.pid, uid: u.uid, cardId: op.token });
        }
        break;
      case 'draw':
        draw(rs, state, ctx.pid, op.count);
        break;
      case 'discard':
        for (let i = 0; i < op.count && p.hand.length > 0; i++) {
          p.discard.push(...p.hand.splice(randomInt(state, p.hand.length), 1));
        }
        break;
      case 'gainNguon':
        p.nguon += op.amount;
        break;
    }
  }
}

function hasFieldKeyword(rs: Ruleset, p: PlayerState, k: Keyword): boolean {
  return [...p.legends, ...p.drones].some((u) => unitKeywords(rs, u).has(k));
}

// =====================================================================
// Nước đi hợp lệ
// =====================================================================

export function legalActions(rs: Ruleset, state: GameState): Action[] {
  if (state.phase === 'over') return [];
  const pid = state.active;
  const p = state.players[pid];
  const opp = state.players[1 - pid];
  if (state.phase === 'coreChoice') return (p.coreChoice ?? []).map((_, index) => ({ type: 'chooseCore', index }));

  const actions: Action[] = [];
  const mine = [...p.legends, ...p.drones];
  const theirs = [...opp.legends, ...opp.drones];
  const seen = new Set<string>();

  p.hand.forEach((cardId, handIndex) => {
    if (seen.has(cardId)) return; // các bản giống nhau chỉ cần liệt kê một lần
    seen.add(cardId);
    const d = def(rs, cardId);
    if (cardCost(rs, state, pid, cardId) > p.nguon) return;
    if (d.type === 'drone') {
      if (p.drones.length < droneSlots(rs, p)) actions.push({ type: 'playCard', handIndex });
    } else if (d.type === 'equipment') {
      for (const u of mine) {
        if (u.owner !== pid) continue;
        if (unitKeywords(rs, u).has('cannotEquip')) continue;
        if (u.equipment.length >= equipSlots(rs, p, u)) continue;
        actions.push({ type: 'playCard', handIndex, target: u.uid });
      }
    } else if (d.type === 'command') {
      if (mine.length === 0) return; // cần người thi triển
      const kind = d.targetKind ?? 'enemyUnit';
      if (kind === 'none') actions.push({ type: 'playCard', handIndex });
      const enemies = theirs.filter((u) => !unitKeywords(rs, u).has('untargetable'));
      const targets = kind === 'enemyUnit' ? enemies : kind === 'allyUnit' ? mine : kind === 'anyUnit' ? [...mine, ...enemies] : [];
      for (const u of targets) actions.push({ type: 'playCard', handIndex, target: u.uid });
    }
  });

  for (const u of mine) {
    if (!canAttack(rs, state, u)) continue;
    const bypass = unitKeywords(rs, u).has('bypassDrones');
    for (const t of opp.drones) actions.push({ type: 'attack', attacker: u.uid, target: t.uid });
    if (opp.drones.length === 0 || bypass) {
      for (const t of opp.legends) actions.push({ type: 'attack', attacker: u.uid, target: t.uid });
    }
  }

  for (const u of mine) {
    if (!unitKeywords(rs, u).has('hijack')) continue;
    if (p.hijackUsedThisTurn || p.nguon < rs.config.hijackCost) continue;
    if (p.drones.length >= droneSlots(rs, p)) continue;
    for (const t of opp.drones) actions.push({ type: 'ability', uid: u.uid, target: t.uid });
  }

  actions.push({ type: 'endTurn' });
  return actions;
}

function canAttack(rs: Ruleset, state: GameState, u: Unit): boolean {
  if (!u.ready) return false;
  const kw = unitKeywords(rs, u);
  if (kw.has('cannotAttack')) return false;
  if (effectiveAtk(rs, state, u) <= 0) return false;
  if (!u.isLegend && u.enteredOnTurn === state.turnNumber && !kw.has('rush') && !u.hijackedUntilEnd) return false;
  return true;
}

// =====================================================================
// Áp dụng hành động
// =====================================================================

export interface ApplyOptions {
  /** Kiểm tra hành động có hợp lệ không (bot tin cậy có thể tắt để chạy nhanh hơn). */
  validate?: boolean;
  /** Bot nhìn trước: không chép nhật ký trận để chạy nhanh hơn (trạng thái trả về có log rỗng). */
  lookahead?: boolean;
}

export function apply(rs: Ruleset, prev: GameState, action: Action, opts: ApplyOptions = {}): GameState {
  if (opts.validate !== false) {
    const key = JSON.stringify(action);
    const legal = legalActions(rs, prev).some((a) => JSON.stringify(a) === key);
    if (!legal) throw new Error(`Nước đi không hợp lệ: ${key}`);
  }
  // Nhật ký chỉ được nối thêm, các sự kiện không bao giờ bị sửa → chép nông là đủ, không cần clone sâu.
  const { log, ...rest } = prev;
  const state = structuredClone(rest) as GameState;
  state.log = opts.lookahead ? [] : [...log];
  switch (action.type) {
    case 'endTurn':
      endTurn(rs, state);
      break;
    case 'chooseCore':
      chooseCore(rs, state, action.index);
      break;
    case 'playCard':
      playCard(rs, state, action.handIndex, action.target);
      break;
    case 'attack':
      attack(rs, state, action.attacker, action.target);
      break;
    case 'ability':
      hijack(rs, state, action.uid, action.target);
      break;
  }
  return state;
}

function chooseCore(rs: Ruleset, state: GameState, index: number): void {
  const p = state.players[state.active];
  const options = p.coreChoice ?? [];
  const cardId = options[index];
  p.cores.push(cardId);
  p.corePile.push(...options.filter((_, i) => i !== index));
  p.coreChoice = null;
  state.phase = 'main';
  const mods = def(rs, cardId).mods ?? {};
  addMods(p.mods, mods);
  if (mods.legendHpBonus) for (const l of p.legends) {
    l.hp += mods.legendHpBonus;
    l.maxHp += mods.legendHpBonus;
  }
  if (mods.legendAtkBonus) for (const l of p.legends) l.atk += mods.legendAtkBonus;
  if (mods.nguonMaxBonus) {
    p.nguonMax += mods.nguonMaxBonus;
    p.nguon += mods.nguonMaxBonus;
  }
  state.log.push({ t: 'coreChosen', player: p.id, cardId });
}

function pickCaster(rs: Ruleset, p: PlayerState, d: CardDef): Unit | undefined {
  const units = [...p.legends, ...p.drones];
  if (d.compat) {
    const match = units.find((u) => def(rs, u.cardId).protocols.includes(d.compat!.protocol));
    if (match) return match;
  }
  return p.legends[0] ?? p.drones[0];
}

function playCard(rs: Ruleset, state: GameState, handIndex: number, targetUid?: string): void {
  const pid = state.active;
  const p = state.players[pid];
  const cardId = p.hand[handIndex];
  const d = def(rs, cardId);
  p.nguon -= cardCost(rs, state, pid, cardId);
  p.hand.splice(handIndex, 1);
  state.log.push({ t: 'play', player: pid, cardId, target: targetUid });
  const target = targetUid ? findUnit(state, targetUid) : undefined;

  if (d.type === 'drone') {
    const u = newUnit(rs, state, pid, cardId, false);
    u.shielded = hasFieldKeyword(rs, p, 'shieldNewDrones');
    p.drones.push(u);
    for (const ops of unitEffects(rs, u, 'onPlay')) runOps(rs, state, ops, { pid, self: u, chosen: target });
  } else if (d.type === 'equipment') {
    if (!target) throw new Error('Trang bị cần mục tiêu');
    target.equipment.push(cardId);
    target.atk += d.bonusAtk ?? 0;
    target.hp += d.bonusHp ?? 0;
    target.maxHp += d.bonusHp ?? 0;
  } else if (d.type === 'command') {
    const caster = pickCaster(rs, p, d);
    for (const ops of (d.effects ?? []).filter((e) => e.trigger === 'onPlay').map((e) => e.ops)) {
      runOps(rs, state, ops, { pid, caster, chosen: target });
    }
    if (d.compat && caster && def(rs, caster.cardId).protocols.includes(d.compat.protocol)) {
      runOps(rs, state, d.compat.ops, { pid, caster, chosen: target });
    }
    p.discard.push(cardId);
  }
  cleanup(rs, state);
}

function attack(rs: Ruleset, state: GameState, attackerUid: string, targetUid: string): void {
  const attacker = findUnit(state, attackerUid)!;
  const target = findUnit(state, targetUid)!;
  const akw = unitKeywords(rs, attacker);
  const tkw = unitKeywords(rs, target);
  state.log.push({ t: 'attack', attacker: attackerUid, target: targetUid });

  attacker.ready = false;
  const atk = effectiveAtk(rs, state, attacker);
  const hpBefore = target.hp;
  const dealt = dealDamage(rs, state, target, atk);

  if (tkw.has('reflectHalf')) dealDamage(rs, state, attacker, Math.floor(dealt / 2));
  if (target.hp > 0) dealDamage(rs, state, attacker, effectiveAtk(rs, state, target));

  if (akw.has('pierce') && target.hp <= 0) {
    const overflow = dealt - hpBefore;
    if (overflow > 0) {
      const opp = state.players[target.controller];
      const next = opp.drones.find((u) => u.uid !== target.uid && u.hp > 0) ?? opp.legends.find((u) => u.uid !== target.uid && u.hp > 0);
      if (next) dealDamage(rs, state, next, overflow);
    }
  }
  if (akw.has('exposedAfterAttack')) attacker.exposed = true;

  const killed = target.hp <= 0;
  cleanup(rs, state);
  if (killed && attacker.hp > 0 && state.phase !== 'over') {
    for (const ops of unitEffects(rs, attacker, 'onKill')) runOps(rs, state, ops, { pid: attacker.controller, self: attacker });
    cleanup(rs, state);
  }
}

function hijack(rs: Ruleset, state: GameState, uid: string, targetUid: string): void {
  const pid = state.active;
  const p = state.players[pid];
  const opp = state.players[1 - pid];
  const t = opp.drones.find((d) => d.uid === targetUid)!;
  p.nguon -= rs.config.hijackCost;
  p.hijackUsedThisTurn = true;
  opp.drones = opp.drones.filter((d) => d.uid !== targetUid);
  t.controller = pid;
  t.hijackedUntilEnd = true;
  p.drones.push(t);
  state.log.push({ t: 'hijack', player: pid, uid: targetUid });
  void uid;
}

// =====================================================================
// Replay
// =====================================================================

export interface Replay {
  engineVersion: string;
  setup: MatchSetup;
  actions: Action[];
}

export const ENGINE_VERSION = '0.1.0';

export function replay(rs: Ruleset, r: Replay): GameState {
  let s = newGame(rs, r.setup);
  for (const a of r.actions) s = apply(rs, s, a);
  return s;
}
