import { createRuleset, DEFAULT_CONFIG, type CardDef, type DeckList, type Protocol, type RulesConfig } from '@octopus/engine';
import cardsJson from '../data/cards.json' with { type: 'json' };

export const CARDS = cardsJson as CardDef[];

export function defaultRuleset(config: RulesConfig = DEFAULT_CONFIG) {
  return createRuleset(CARDS, config);
}

const PREFIX: Record<Exclude<Protocol, 'Neutral'>, string> = {
  XungKich: 'xk',
  AnSat: 'as',
  PhaoDai: 'pd',
  XamNhap: 'xn',
  KySu: 'ks',
};

const LEGENDS: Record<string, { ex: string; s: string; a: string; b: string }> = {
  xk: { ex: 'xk_alucas', s: 'xk_alucas_beta', a: 'xk_razor', b: 'xk_brute' },
  as: { ex: 'as_hi', s: 'as_hi_echo', a: 'as_kael', b: 'as_shade' },
  pd: { ex: 'pd_t3', s: 'pd_t3r', a: 'pd_bastion', b: 'pd_wall' },
  xn: { ex: 'xn_code34', s: 'xn_code34_copy', a: 'xn_glitch', b: 'xn_proxy' },
  ks: { ex: 'ks_beso', s: 'ks_beso_mk2', a: 'ks_mira', b: 'ks_wrench' },
};

const CORES = ['core_giap_nhe', 'core_du_tru', 'core_kho_vu_khi', 'core_trai_linh', 'core_bat_tu', 'core_song_kiem'];

/** Bộ bài mẫu cho mỗi Giao thức: bản có AI Thế hệ Zero (Ex) và bản dùng bản sao lỗi (S). */
function sampleDeck(protocol: Exclude<Protocol, 'Neutral'>, withEx: boolean): DeckList {
  const p = PREFIX[protocol];
  const L = LEGENDS[p];
  return {
    id: `${p}_${withEx ? 'ex' : 'noex'}`,
    name: `${protocol} ${withEx ? '(có Ex)' : '(không Ex)'}`,
    protocol,
    legends: [withEx ? L.ex : L.s, L.a, L.b, 'nt_merc'],
    main: {
      [`${p}_d_f`]: 3,
      [`${p}_d_d`]: 3,
      [`${p}_d_c`]: 3,
      [`${p}_d_b`]: 3,
      [`${p}_e_f`]: 3,
      [`${p}_e_c`]: 3,
      [`${p}_c_d`]: 3,
      [`${p}_c_b`]: 2,
      nt_d_f: 3,
      nt_d_d: 3,
      nt_e_f: 3,
      nt_c_f: 3,
      nt_c_d: 3,
      nt_e_d: 2,
    },
    cores: [...CORES],
  };
}

export const PROTOCOLS = Object.keys(PREFIX) as Exclude<Protocol, 'Neutral'>[];

export const SAMPLE_DECKS: DeckList[] = PROTOCOLS.flatMap((p) => [sampleDeck(p, false), sampleDeck(p, true)]);

export function getDeck(id: string): DeckList {
  const d = SAMPLE_DECKS.find((x) => x.id === id);
  if (!d) throw new Error(`Không có bộ bài "${id}". Có: ${SAMPLE_DECKS.map((x) => x.id).join(', ')}`);
  return d;
}
