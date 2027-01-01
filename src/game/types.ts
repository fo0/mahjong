export type Suit =
  | 'man'
  | 'pin'
  | 'sou'
  | 'wind'
  | 'dragon'
  | 'flower'
  | 'season';

export type GroupId =
  | 'man-1'
  | 'man-2'
  | 'man-3'
  | 'man-4'
  | 'man-5'
  | 'man-6'
  | 'man-7'
  | 'man-8'
  | 'man-9'
  | 'pin-1'
  | 'pin-2'
  | 'pin-3'
  | 'pin-4'
  | 'pin-5'
  | 'pin-6'
  | 'pin-7'
  | 'pin-8'
  | 'pin-9'
  | 'sou-1'
  | 'sou-2'
  | 'sou-3'
  | 'sou-4'
  | 'sou-5'
  | 'sou-6'
  | 'sou-7'
  | 'sou-8'
  | 'sou-9'
  | 'wind-east'
  | 'wind-south'
  | 'wind-west'
  | 'wind-north'
  | 'dragon-red'
  | 'dragon-green'
  | 'dragon-white'
  | 'flower'
  | 'season';

export interface TileFace {
  readonly faceId: string;
  readonly groupId: GroupId;
  readonly suit: Suit;
  readonly label: string;
}

export interface TileGroup {
  readonly groupId: GroupId;
  readonly suit: Suit;
  readonly faces: readonly [TileFace, TileFace, TileFace, TileFace];
}

export interface Slot {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Tile extends Slot {
  readonly groupId: GroupId;
  readonly faceId: string;
  readonly removed: boolean;
}

export type LevelRect = readonly [z: number, x: number, y: number, cols: number, rows: number];

export interface LevelConfig {
  readonly level: number;
  readonly name: string;
  readonly groups: number;
  readonly hints: number;
  readonly shuffles: number;
  readonly undos: number;
  readonly rects: readonly LevelRect[];
}

export type MovePair = readonly [number, number];

export type GameStatus = 'playing' | 'stuck' | 'won' | 'lost';

export interface GameState {
  readonly level: number;
  readonly seed: number;
  readonly tiles: readonly Tile[];
  readonly history: readonly MovePair[];
  readonly hintsLeft: number;
  readonly shufflesLeft: number;
  readonly undosLeft: number;
  readonly elapsedMs: number;
  readonly status: GameStatus;
  readonly countedInStats: boolean;
}

export type Rng = () => number;
