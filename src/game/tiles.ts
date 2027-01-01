import type { GroupId, Suit, TileFace, TileGroup } from './types';

function makeIdenticalGroup(
  groupId: GroupId,
  suit: Suit,
  faceId: string,
  label: string,
): TileGroup {
  const face: TileFace = { faceId, groupId, suit, label };
  return {
    groupId,
    suit,
    faces: [face, face, face, face],
  };
}

const NUMBER_GROUPS: TileGroup[] = [
  ...Array.from({ length: 9 }, (_, i) => {
    const n = i + 1;
    return makeIdenticalGroup(`man-${n}` as GroupId, 'man', `Man${n}`, `Zeichen ${n}`);
  }),
  ...Array.from({ length: 9 }, (_, i) => {
    const n = i + 1;
    return makeIdenticalGroup(`pin-${n}` as GroupId, 'pin', `Pin${n}`, `Kreis ${n}`);
  }),
  ...Array.from({ length: 9 }, (_, i) => {
    const n = i + 1;
    return makeIdenticalGroup(`sou-${n}` as GroupId, 'sou', `Sou${n}`, `Bambus ${n}`);
  }),
];

const WIND_GROUPS: TileGroup[] = [
  makeIdenticalGroup('wind-east', 'wind', 'Ton', 'Ostwind'),
  makeIdenticalGroup('wind-south', 'wind', 'Nan', 'Südwind'),
  makeIdenticalGroup('wind-west', 'wind', 'Shaa', 'Westwind'),
  makeIdenticalGroup('wind-north', 'wind', 'Pei', 'Nordwind'),
];

const DRAGON_GROUPS: TileGroup[] = [
  makeIdenticalGroup('dragon-red', 'dragon', 'Chun', 'Roter Drache'),
  makeIdenticalGroup('dragon-green', 'dragon', 'Hatsu', 'Grüner Drache'),
  makeIdenticalGroup('dragon-white', 'dragon', 'Haku', 'Weißer Drache'),
];

const FLOWER_GROUP: TileGroup = {
  groupId: 'flower',
  suit: 'flower',
  faces: [
    { faceId: 'Flower1', groupId: 'flower', suit: 'flower', label: 'Blume: Pflaume' },
    { faceId: 'Flower2', groupId: 'flower', suit: 'flower', label: 'Blume: Orchidee' },
    { faceId: 'Flower3', groupId: 'flower', suit: 'flower', label: 'Blume: Chrysantheme' },
    { faceId: 'Flower4', groupId: 'flower', suit: 'flower', label: 'Blume: Bambus' },
  ],
};

const SEASON_GROUP: TileGroup = {
  groupId: 'season',
  suit: 'season',
  faces: [
    { faceId: 'Season1', groupId: 'season', suit: 'season', label: 'Jahreszeit: Frühling' },
    { faceId: 'Season2', groupId: 'season', suit: 'season', label: 'Jahreszeit: Sommer' },
    { faceId: 'Season3', groupId: 'season', suit: 'season', label: 'Jahreszeit: Herbst' },
    { faceId: 'Season4', groupId: 'season', suit: 'season', label: 'Jahreszeit: Winter' },
  ],
};

export const TILE_GROUPS: readonly TileGroup[] = [
  ...NUMBER_GROUPS,
  ...WIND_GROUPS,
  ...DRAGON_GROUPS,
  FLOWER_GROUP,
  SEASON_GROUP,
];

const FACE_BY_ID = new Map<string, TileFace>();
const GROUP_BY_ID = new Map<GroupId, TileGroup>();

for (const group of TILE_GROUPS) {
  GROUP_BY_ID.set(group.groupId, group);
  for (const face of group.faces) {
    FACE_BY_ID.set(face.faceId, face);
  }
}

export function getFaceById(faceId: string): TileFace | undefined {
  return FACE_BY_ID.get(faceId);
}

export function getGroupById(groupId: GroupId): TileGroup | undefined {
  return GROUP_BY_ID.get(groupId);
}

export function isValidGroupId(value: string): value is GroupId {
  return GROUP_BY_ID.has(value as GroupId);
}

export function isValidFaceForGroup(faceId: string, groupId: GroupId): boolean {
  const face = FACE_BY_ID.get(faceId);
  return face !== undefined && face.groupId === groupId;
}
