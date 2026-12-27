/** 共享类型定义。 */

/** 内置词沿用小写英文 id。导入词按词义区分，不能用英文反查唯一词条。 */
export interface WordPair {
  id: string;
  en: string;
  cn: string;
}

export type QuizType = 'en2cn' | 'cn2en' | 'spell' | 'listen';
export type BattleMode = 'classic' | 'sun';

/** 两种学习能力：识义（选择题）与拼写（字母卡拼词）。 */
export type Ability = 'sense' | 'spell';

export function abilityOf(type: QuizType): Ability {
  return type === 'spell' ? 'spell' : 'sense';
}

/** 一道题的完整描述。 */
export interface Question {
  word: WordPair;
  type: QuizType;
  /** 选择题选项（含正确答案，已打乱）。 */
  options: string[];
  /** 拼词题字母卡（正确字母 + 干扰字母，已打乱）。 */
  cards: string[];
}

/** 题目作答结果：首答是否独立答对，最终以何种方式完成。 */
export interface AnswerOutcome {
  /** 首答：正确 / 错误。 */
  first: 'correct' | 'wrong';
  /** 最终完成方式：独立答对 / 提示后纠正 / 揭示答案。 */
  final: 'correct' | 'hinted' | 'revealed';
  /** 首答错误时，选中的干扰项（用于对比反馈）。 */
  wrongPick?: string;
}

export interface PlantDef {
  kind: 'sprout' | 'wall' | 'slow' | 'frost' | 'bloom' | 'solar';
  name: string;
  desc: string;
  cost: number;
  /** 被啃食耐久（秒）。 */
  hp: number;
}

export interface ZombieKindDef {
  kind: 'walker' | 'runner' | 'armor' | 'fold' | 'seal' | 'binder' | 'atlas';
  boss?: boolean;
  name: string;
  speed: number;
  desc: string;
  hp: number;
  /** 每秒啃食植物耐久。 */
  eatDps: number;
}

export interface SpawnItem {
  /** 相对本波开始的秒数。 */
  t: number;
  row: number;
  kind: ZombieKindDef['kind'];
}

export interface QuestionSlot {
  /** 相对本波开始的秒数。 */
  t: number;
  types: QuizType[];
}

export interface WaveDef {
  name: string;
  /** 波前预告文案。 */
  preview: string;
  spawns: SpawnItem[];
  questionSlots: QuestionSlot[];
  /** 本波开始解锁的植物。 */
  unlock: Array<'sprout' | 'wall' | 'slow' | 'frost' | 'bloom' | 'solar'>;
  /** 守完本波的阳光补给。 */
  sunBonus: number;
}

export interface LevelDef {
  id: string;
  name: string;
  chapter: string;
  rows: number;
  cols: number;
  startSun: number;
  words: WordPair[];
  waves: WaveDef[];
  /** 融合配方说明。 */
  fusionHint: string;
}

export type GameEvent =
  | { type: 'plant'; row: number; col: number }
  | { type: 'shoot'; row: number; col: number; frost: boolean }
  | { type: 'hit'; row: number; x: number }
  | { type: 'sun'; row: number; col: number; amount: number }
  | { type: 'zombieDie'; row: number; x: number }
  | { type: 'plantEaten'; row: number; col: number }
  | { type: 'mower'; row: number }
  | { type: 'breach'; row: number }
  | { type: 'fuse'; row: number; col: number }
  | { type: 'waveStart'; index: number }
  | { type: 'waveClear'; index: number }
  | { type: 'volley'; row: number };
