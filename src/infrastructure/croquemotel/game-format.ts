/** The shapes the game's HTTP API sends, limited to the fields the optimizer reads. */

export type GameGuest = {
  id: number;
  name?: string;
  type: string | { name: string };
  likes: number | null;
  dislikes: number | null;
  effects: number | null;
  isVip: boolean | null;
  movePenalty: number | null;
  stayDays: number;
  troubleCount: number | null;
  bonusHappy: number | null;
  baseHappyBonus: number | null;
  /** The machine the guest asks for, and until when, in game hours. @spec service.from-api */
  serviceType?: string | null;
  serviceEndHours?: number | null;
};

export type GameEquipment = string | { name: string } | null;

export type GameRoom = {
  id: number;
  type: string;
  position: number;
  /** What a special room is, `"lab"` for an Institut du bonheur, or what a machine does, `"wash"` for a laundry. */
  service?: string | { name: string };
  level?: number | { level: number };
  damages?: number;
  equipment1?: GameEquipment;
  equipment2?: GameEquipment;
  buildingEndAt?: string | null;
  itemToTake?: string | null;
  serviceEndAt?: string | null;
  satisfaction?: number;
  gain?: number;
  guest?: GameGuest | null;
};

export type GameHotel = {
  level: number;
  gameTime: { totalHours: number; serverTime: number; hourMs: number };
  /** The tokens in the till. @spec snapshot.tokens */
  tokens?: number;
  /** The till, and the Consortium's next tax. @spec snapshot.tax */
  money?: number;
  tax?: { amount: number } | null;
  staffs?: Array<{ id: number; job?: string | null; jobEndHours?: number | null; room?: { id: number } | null }>;
  waitingList?: GameGuest[];
  /** Copies in stock, by item name; only the owner sees it. */
  items?: Record<string, number>;
  floors: Array<{ level: number; rooms: GameRoom[] }>;
};

export type GameResearch = Partial<Record<"satisfaction_bonus" | "spec_bomb" | "spec_aqua" | "spec_vegetal" | "repair_cost" | "damage_resist" | "spec_fire" | "item_drop" | "adaptability" | "attend_cost" | "attend_chance" | "attend_duration" | "padded_cell" | "service_medium", number>>;
