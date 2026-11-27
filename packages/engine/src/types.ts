// ===== Dữ liệu thẻ (định nghĩa tĩnh, nạp từ cards.json) =====

export type Tier = 'F' | 'D' | 'C' | 'B' | 'A' | 'S' | 'Ex';
export type CardType = 'legend' | 'drone' | 'equipment' | 'command' | 'core' | 'event';
export type Protocol = 'XungKich' | 'AnSat' | 'PhaoDai' | 'XamNhap' | 'KySu' | 'Neutral';

/** Từ khóa có sẵn trong engine. Mỗi từ khóa có một đoạn code dùng chung. */
export type Keyword =
  | 'rush' // Drone đánh được ngay lượt ra sân
  | 'bypassDrones' // đánh thẳng Legend dù đối thủ còn Drone
  | 'pierce' // sát thương dư đánh tiếp sang thẻ địch kế bên
  | 'reflectHalf' // kẻ tấn công nhận thêm một nửa sát thương nó gây ra cho thẻ này
  | 'cannotAttack'
  | 'cannotEquip'
  | 'untargetable' // Lệnh của đối thủ không chọn được
  | 'notFirstLegend' // không được là Legend ra sân đầu tiên
  | 'exposedAfterAttack' // đã tấn công thì nhận gấp đôi sát thương đến lượt sau của chủ
  | 'shieldNewDrones' // Drone của chủ không thể bị hạ cho đến lượt sau của chủ
  | 'equipDiscount' // Trang bị của chủ rẻ hơn 1 Nguồn
  | 'hijack'; // trả 2 Nguồn: chiếm 1 Drone địch đến hết lượt (code34)

export type Trigger = 'onPlay' | 'onTurnStart' | 'onDeath' | 'onKill';

export type TargetSel =
  | 'chosen' // mục tiêu người chơi chọn khi đánh thẻ
  | 'self' // chính thẻ mang hiệu ứng
  | 'caster' // người thi triển Lệnh
  | 'allyLegends'
  | 'allyDrones'
  | 'enemyDrones'
  | 'enemyLegends'
  | 'allEnemies';

export type Op =
  | { op: 'damage'; target: TargetSel; amount: number }
  | { op: 'heal'; target: TargetSel; amount: number }
  | { op: 'buff'; target: TargetSel; atk?: number; hp?: number }
  | { op: 'summon'; token: string; count: number }
  | { op: 'draw'; count: number }
  | { op: 'discard'; count: number }
  | { op: 'gainNguon'; amount: number };

export interface EffectDef {
  trigger: Trigger;
  ops: Op[];
}

/** Ai được chọn làm mục tiêu khi đánh một Lệnh hoặc Trang bị. */
export type TargetKind = 'none' | 'enemyUnit' | 'allyUnit' | 'anyUnit';

/** Sửa luật cho Lõi và Biến cố (đơn giản, dạng số). */
export interface RuleMods {
  legendHpBonus?: number;
  legendAtkBonus?: number;
  nguonMaxBonus?: number;
  equipDiscount?: number;
  commandDiscount?: number;
  drawOnFirstDroneDeath?: boolean;
  reviveLegendOnce?: boolean;
  legendEquipSlots?: number;
  droneHpBonus?: number;
  droneSlotBonus?: number;
  lowTierDroneBonus?: number; // Drone tier F, D +x/+x
  floodFromTurn?: number; // từ lượt này, cuối mỗi lượt mọi thẻ mất 1 Thủ
}

export interface CardDef {
  id: string;
  name: string;
  type: CardType;
  tier: Tier;
  protocols: Protocol[];
  cost?: number; // giá Nguồn (Legend/Lõi/Biến cố không có)
  atk?: number;
  hp?: number;
  keywords?: Keyword[];
  effects?: EffectDef[];
  /** Drone tier B: "Liên kết với X" — Legend X được cộng chỉ số khi Drone này còn sân. */
  link?: { legendId: string; atk: number };
  /** Trang bị */
  bonusAtk?: number;
  bonusHp?: number;
  grantKeywords?: Keyword[];
  grantEffects?: EffectDef[];
  /** Lệnh / Trang bị */
  targetKind?: TargetKind;
  /** Lệnh: hiệu ứng thêm khi người thi triển đúng Giao thức */
  compat?: { protocol: Protocol; ops: Op[] };
  /** Lõi / Biến cố */
  mods?: RuleMods;
  text?: string;
  token?: boolean;
}

export interface DeckList {
  id: string;
  name: string;
  protocol: Protocol;
  legends: string[]; // 4 Legend, theo thứ tự muốn ra sân
  main: Record<string, number>; // cardId -> số bản
  cores: string[]; // 6 Lõi
}

// ===== Trạng thái trận =====

export type PlayerId = 0 | 1;
export type Format = 'bo3' | 'bo5' | 'bo7';

export interface Unit {
  uid: string;
  cardId: string;
  owner: PlayerId;
  controller: PlayerId; // khác owner khi bị code34 chiếm
  isLegend: boolean;
  atk: number; // chỉ số gốc sau buff vĩnh viễn
  hp: number; // Thủ hiện tại
  maxHp: number;
  ready: boolean;
  enteredOnTurn: number; // turnNumber toàn trận khi ra sân
  equipment: string[];
  exposed: boolean; // Hi: nhận gấp đôi sát thương
  shielded: boolean; // T3: không thể bị hạ
  hijackedUntilEnd?: boolean;
}

export interface PlayerState {
  id: PlayerId;
  deckId: string;
  deck: string[]; // đỉnh bộ bài = phần tử cuối
  hand: string[];
  discard: string[];
  legendQueue: string[]; // Legend chưa ra sân, theo thứ tự
  legends: Unit[];
  drones: Unit[];
  lives: number;
  legendsDeployed: number;
  nguon: number;
  nguonMax: number;
  turnsTaken: number;
  corePile: string[];
  cores: string[];
  coreChoice: string[] | null;
  fatigue: number;
  mods: Required<Pick<RuleMods, 'legendHpBonus' | 'legendAtkBonus' | 'nguonMaxBonus' | 'equipDiscount' | 'commandDiscount'>> & RuleMods;
  reviveUsed: boolean;
  droneDiedThisTurn: boolean;
  hijackUsedThisTurn: boolean;
}

export interface GameState {
  seed: number;
  rng: number; // trạng thái RNG hiện tại
  format: Format;
  turnNumber: number; // tổng số lượt đã bắt đầu (cả hai người)
  active: PlayerId;
  firstPlayer: PlayerId;
  phase: 'main' | 'coreChoice' | 'over';
  winner: PlayerId | null | 'draw';
  endReason?: 'lives' | 'turnLimit';
  eventId: string | null;
  players: [PlayerState, PlayerState];
  nextUid: number;
  log: GameEvent[];
}

// ===== Hành động và sự kiện =====

export type Action =
  | { type: 'playCard'; handIndex: number; target?: string }
  | { type: 'attack'; attacker: string; target: string }
  | { type: 'ability'; uid: string; target: string }
  | { type: 'chooseCore'; index: number }
  | { type: 'endTurn' };

export type GameEvent =
  | { t: 'turnStart'; player: PlayerId; turn: number }
  | { t: 'draw'; player: PlayerId; cardId: string }
  | { t: 'fatigue'; player: PlayerId; amount: number }
  | { t: 'legendDeploy'; player: PlayerId; uid: string; cardId: string }
  | { t: 'play'; player: PlayerId; cardId: string; target?: string }
  | { t: 'summon'; player: PlayerId; uid: string; cardId: string }
  | { t: 'attack'; attacker: string; target: string }
  | { t: 'damage'; uid: string; amount: number }
  | { t: 'death'; uid: string; cardId: string; owner: PlayerId }
  | { t: 'lifeLost'; player: PlayerId; livesLeft: number }
  | { t: 'revive'; uid: string }
  | { t: 'coreOffer'; player: PlayerId; options: string[] }
  | { t: 'coreChosen'; player: PlayerId; cardId: string }
  | { t: 'hijack'; player: PlayerId; uid: string }
  | { t: 'gameOver'; winner: PlayerId | 'draw'; reason: string };
