import type { Format, Tier } from './types.ts';

/**
 * Các "núm vặn" luật chơi. Nhóm thiết kế chỉnh ở đây (sau này xuất từ tab Knobs trên Google Sheets).
 * Các giá trị đánh dấu TẠM là chỗ luật chưa chốt.
 */
export interface RulesConfig {
  startNguon: number;
  maxNguon: number;
  handLimit: number;
  startingHand: number;
  droneSlots: number;
  equipSlotsPerUnit: number;
  legendTurns: number[]; // lượt của người chơi mà Legend thứ k ra sân
  coreTurns: number[];
  coreOffer: number; // số Lõi lật ra
  coreOfferBehind: number; // số Lõi lật ra khi đang ít Mạng hơn
  maxCores: number;
  drawOnLegendLoss: number;
  hijackCost: number;
  /** TẠM: giới hạn tổng số lượt (cả hai người). Hết lượt: ai nhiều Mạng hơn thắng, rồi tới tổng Thủ Legend. */
  turnLimit: number;
  /**
   * TẠM — chống kẹt trận: từ lượt này (đếm cả hai người), đầu mỗi lượt mọi Legend của người đang đi
   * mất 1 Thủ, cứ thêm 4 lượt thì tăng thêm 1. 0 = tắt.
   */
  suddenDeathFromTurn: number;
  /** TẠM — bù cho người đi sau: số thẻ bốc thêm lúc đầu trận. */
  secondPlayerExtraCards: number;
  /** TẠM: rút bài khi hết bộ: mỗi lần mọi Legend của người đó mất sát thương tăng dần 1, 2, 3… */
  deckOut: 'fatigue';
  legendsByFormat: Record<Format, number>;
  tierBudget: Record<Tier, number>;
  deckBudget: number;
  maxCopies: number;
  maxCopiesByTier: Partial<Record<Tier, number>>;
  mainDeckSize: number;
  coresPerDeck: number;
  legendsPerDeck: number;
}

export const DEFAULT_CONFIG: RulesConfig = {
  startNguon: 2,
  maxNguon: 10,
  handLimit: 8,
  startingHand: 5,
  droneSlots: 5,
  equipSlotsPerUnit: 1,
  legendTurns: [1, 5, 10, 15],
  coreTurns: [5, 10, 15],
  coreOffer: 3,
  coreOfferBehind: 4,
  maxCores: 3,
  drawOnLegendLoss: 1,
  hijackCost: 2,
  turnLimit: 60,
  suddenDeathFromTurn: 40,
  secondPlayerExtraCards: 1,
  deckOut: 'fatigue',
  legendsByFormat: { bo3: 2, bo5: 3, bo7: 4 },
  tierBudget: { F: 0, D: 1, C: 2, B: 3, A: 5, S: 8, Ex: 15 },
  deckBudget: 100,
  maxCopies: 3,
  maxCopiesByTier: { A: 2, S: 1, Ex: 1 },
  mainDeckSize: 40,
  coresPerDeck: 6,
  legendsPerDeck: 4,
};
