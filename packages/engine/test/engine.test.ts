import { describe, expect, it } from 'vitest';
import { apply, legalActions, newGame, replay, validateDeck, type Action, type GameState, type Format, type Unit } from '../src/index.ts';
import { defaultRuleset, getDeck, SAMPLE_DECKS } from '../../cards/src/index.ts';
import { GreedyBot, RandomBot, playMatch } from '../../bots/src/index.ts';

const rs = defaultRuleset();

function game(deckA = 'xk_ex', deckB = 'pd_noex', format: Format = 'bo3', seed = 42): GameState {
  return newGame(rs, { seed, format, decks: [getDeck(deckA), getDeck(deckB)], eventId: null, firstPlayer: 0 });
}

function addDrone(state: GameState, pid: 0 | 1, cardId: string, hp = 3, atk = 1): Unit {
  const u: Unit = {
    uid: `t${state.nextUid++}`, cardId, owner: pid, controller: pid, isLegend: false, atk, hp, maxHp: hp,
    ready: true, enteredOnTurn: 0, equipment: [], exposed: false, shielded: false,
  };
  state.players[pid].drones.push(u);
  return u;
}

const endTurn: Action = { type: 'endTurn' };

describe('thiết lập trận', () => {
  it('người đi trước bốc 5 và không bốc ở lượt đầu; người đi sau bốc 6 (bù lượt)', () => {
    const s = game();
    expect(s.players[0].hand.length).toBe(5);
    expect(s.players[1].hand.length).toBe(6);
    expect(s.players[0].nguon).toBe(2);
  });

  it('chống kẹt trận: từ lượt 40, đầu lượt Legend của người đang đi mất Thủ', () => {
    let s = game();
    s = apply(rs, s, endTurn); // người 1 có Legend
    s = apply(rs, s, endTurn);
    s.turnNumber = 39;
    s = apply(rs, s, endTurn); // bắt đầu lượt 40 của người 1
    const hits = s.log.filter((e) => e.t === 'damage' && s.players[1].legends.some((l) => l.uid === e.uid));
    expect(hits.length).toBeGreaterThan(0);
  });

  it('Bo3 có 2 Mạng, Bo5 có 3, Bo7 có 4', () => {
    expect(game('xk_ex', 'pd_noex', 'bo3').players[0].lives).toBe(2);
    expect(game('xk_ex', 'pd_noex', 'bo5').players[0].lives).toBe(3);
    expect(game('xk_ex', 'pd_noex', 'bo7').players[0].lives).toBe(4);
  });

  it('T3 (notFirstLegend) không bao giờ ra sân đầu tiên', () => {
    const s = game('pd_ex', 'xk_ex');
    expect(s.players[0].legends[0].cardId).not.toBe('pd_t3');
  });
});

describe('Legend ra sân theo giai đoạn', () => {
  it('Legend thứ hai ra sân ở lượt thứ 5 của người chơi', () => {
    let s = game('xk_noex', 'as_noex', 'bo5');
    while (s.players[0].turnsTaken < 5) s = apply(rs, s, s.phase === 'coreChoice' ? { type: 'chooseCore', index: 0 } : endTurn);
    expect(s.players[0].legends.length).toBe(2);
  });

  it('sân trống Legend thì Legend kế tiếp ra sớm', () => {
    let s = game('xk_noex', 'as_noex', 'bo5');
    s = apply(rs, s, endTurn); // sang lượt người 1
    s.players[0].legends = []; // giả lập Legend đã chết
    s = apply(rs, s, endTurn); // về lượt người 0 (lượt 2 của họ)
    expect(s.players[0].legends.length).toBe(1);
  });
});

describe('Tuyến Drone', () => {
  it('đối thủ còn Drone thì không được đánh Legend', () => {
    const s = game('xk_noex', 'pd_noex');
    addDrone(s, 1, 'pd_d_f');
    const legend = s.players[0].legends[0];
    const targets = legalActions(rs, s).filter((a) => a.type === 'attack' && a.attacker === legend.uid).map((a) => (a as { target: string }).target);
    expect(targets).not.toContain(s.players[1].legends[0]?.uid ?? 'none');
    expect(targets.length).toBe(1);
  });

  it('bypassDrones (Hi) được đánh thẳng Legend', () => {
    const s = game('as_ex', 'pd_noex');
    addDrone(s, 1, 'pd_d_f');
    s.players[1].legends.push({ ...s.players[0].legends[0], uid: 'enemyL', owner: 1, controller: 1, cardId: 'pd_wall' });
    const hi = s.players[0].legends[0];
    expect(hi.cardId).toBe('as_hi');
    const targets = legalActions(rs, s).filter((a) => a.type === 'attack' && a.attacker === hi.uid).map((a) => (a as { target: string }).target);
    expect(targets).toContain('enemyL');
  });
});

describe('chiến đấu', () => {
  it('Legend chết thì mất 1 Mạng; Bo3 mất 2 Mạng là thua', () => {
    let s = game('xk_noex', 'pd_noex', 'bo3');
    s = apply(rs, s, endTurn);
    s = apply(rs, s, endTurn); // người 0, lượt 2 — người 1 đã có Legend
    const enemy = s.players[1].legends[0];
    enemy.hp = 1;
    const att = s.players[0].legends[0];
    s = apply(rs, s, { type: 'attack', attacker: att.uid, target: enemy.uid });
    expect(s.players[1].lives).toBe(1);
    expect(s.phase).not.toBe('over');
    s = apply(rs, s, endTurn); // người 1 nhận Legend mới ngay vì sân trống
    expect(s.players[1].legends.length).toBe(1);
    s.players[1].legends[0].hp = 0;
    s = apply(rs, s, endTurn); // dọn dẹp xảy ra ở hành động tiếp theo
    expect(s.phase).toBe('over');
    expect(s.winner).toBe(0);
  });

  it('pierce (Alucaz): sát thương dư đánh tiếp sang thẻ kế bên', () => {
    const s = game('xk_ex', 'pd_noex');
    const alucaz = s.players[0].legends[0];
    expect(alucaz.cardId).toBe('xk_alucaz');
    const d1 = addDrone(s, 1, 'pd_d_f', 3);
    const d2 = addDrone(s, 1, 'pd_d_f', 10);
    const after = apply(rs, s, { type: 'attack', attacker: alucaz.uid, target: d1.uid });
    expect(after.players[1].drones.find((d) => d.uid === d1.uid)).toBeUndefined();
    expect(after.players[1].drones.find((d) => d.uid === d2.uid)!.hp).toBe(10 - (alucaz.atk - 3));
  });

  it('reflectHalf: kẻ tấn công nhận thêm một nửa sát thương', () => {
    const s = game('xk_noex', 'pd_noex');
    const att = s.players[0].legends[0];
    const before = att.hp;
    const tower = addDrone(s, 1, 'pd_d_c', 20, 0);
    const after = apply(rs, s, { type: 'attack', attacker: att.uid, target: tower.uid });
    const atkNow = after.players[0].legends[0];
    expect(atkNow.hp).toBe(before - Math.floor(att.atk / 2));
  });

  it('code34 chiếm Drone đến hết lượt rồi trả lại', () => {
    let s = game('xn_ex', 'pd_noex');
    s = apply(rs, s, endTurn);
    s = apply(rs, s, endTurn);
    const code34 = s.players[0].legends[0];
    expect(code34.cardId).toBe('xn_code34');
    const d = addDrone(s, 1, 'pd_d_f');
    s = apply(rs, s, { type: 'ability', uid: code34.uid, target: d.uid });
    expect(s.players[0].drones.some((x) => x.uid === d.uid)).toBe(true);
    s = apply(rs, s, endTurn);
    expect(s.players[1].drones.some((x) => x.uid === d.uid)).toBe(true);
  });
});

describe('bộ bài và Ngân sách Tier', () => {
  it('mọi bộ bài mẫu hợp lệ', () => {
    for (const d of SAMPLE_DECKS) expect(validateDeck(rs, d).errors).toEqual([]);
  });

  it('phát hiện vượt ngân sách và quá giới hạn bản sao', () => {
    const d = structuredClone(getDeck('xk_ex'));
    d.main.xk_c_b = 3;
    d.main.nt_c_d = 2;
    d.cores = ['core_bat_tu', 'core_bat_tu', 'core_song_kiem', 'core_song_kiem', 'core_bat_tu', 'core_song_kiem'];
    const errors = validateDeck(rs, d).errors.join(' ');
    expect(errors).toMatch(/Vượt Ngân sách/);
  });
});

describe('tính xác định và độ bền', () => {
  it('cùng seed + cùng chuỗi hành động → cùng kết quả (replay)', () => {
    const setup = { seed: 7, format: 'bo3' as Format, decks: [getDeck('ks_ex'), getDeck('as_ex')] as [never, never], eventId: undefined };
    const a = playMatch(rs, setup, [GreedyBot, GreedyBot], 99);
    const b = playMatch(rs, setup, [GreedyBot, GreedyBot], 99);
    expect(a.state.winner).toBe(b.state.winner);
    expect(a.actions).toEqual(b.actions);
    const r = replay(rs, { engineVersion: '0.1.0', setup, actions: a.actions });
    expect(r.winner).toBe(a.state.winner);
    expect(r.turnNumber).toBe(a.state.turnNumber);
  });

  it('300 trận bot ngẫu nhiên đều kết thúc, không lỗi', () => {
    for (let g = 0; g < 300; g++) {
      const A = SAMPLE_DECKS[g % SAMPLE_DECKS.length];
      const B = SAMPLE_DECKS[(g * 7 + 3) % SAMPLE_DECKS.length];
      const format = (['bo3', 'bo5', 'bo7'] as Format[])[g % 3];
      const { state } = playMatch(rs, { seed: g, format, decks: [A, B] }, [RandomBot, RandomBot], g + 1);
      expect(state.phase).toBe('over');
    }
  }, 60_000);
});
