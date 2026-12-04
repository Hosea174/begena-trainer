import { PLAY_STRINGS } from "./engine.ts";
import nigatSongs from "./data/nigat-songs.json";
import { latinAlias } from "./search.ts";
import { createScore, noteError, parseNotation, type Notation } from "./notes.ts";

export { parseNotation };

const practiceLevels = [
  ["Scale", "ቅኝት", "231542\n245132"],
  ["Doubles", "ሁለቴ", "22 33 11 55 44\n44 55 11 33 22"],
  ["Triples", "ሦስቴ", "222 333 111 555 444\n444 555 111 333 222"],
  ["Threes", "ሦስት ተከታታይ", "231 315 154\n451 513 132"],
  ["Skips", "መዝለል", "21 35 14\n41 53 12"],
  ["From the tonic", "ከመነሻው", "23 21 25 24\n42 52 12 32"],
];

const cadenceLevels = [
  ["Opening pulse", "መሠረታዊ ምት", "232 121 542"],
  ["Two-bar drone", "ድርብ ድርደራ", "223 132 454 222"],
  ["Stepwise bridge", "መሻገሪያ", "542 312 154 232"],
  ["Closing cadence", "መዝጊያ ሐረግ", "423 154 312 222"],
];

type LessonInfo = {
  id?: string;
  title: string;
  geez?: string;
  preset?: string;
  tempo?: number;
  video?: string;
  videoAm?: string;
  by?: string;
  start?: number;
  levels?: string[];
  levelsAm?: string[];
  levelStarts?: number[];
};

export type Lesson = LessonInfo & {
  kind: string;
  lines: Notation;
  lyrics?: string[][];
  lineLyrics?: string[];
  mode?: string;
};

function buildExercise({ id, title, geez, preset, tempo, video, videoAm, by, items }: LessonInfo & { items: string[][] }): Lesson {
  const levelStarts = [];
  const rawLines = [];
  for (const [, , notation] of items) {
    levelStarts.push(rawLines.length);
    for (const line of notation.split("\n")) {
      if (line.trim()) rawLines.push(line.trim());
    }
  }
  return {
    id,
    title,
    geez,
    kind: "Exercise",
    ...(preset ? { preset } : {}),
    tempo,
    ...(video ? { video } : {}),
    ...(videoAm ? { videoAm } : {}),
    ...(by ? { by } : {}),
    levels: items.map(entry => entry[0]),
    levelsAm: items.map(entry => entry[1]),
    levelStarts,
    lines: parseNotation(rawLines.join("\n")),
  };
}

function buildScore({ id, title, geez, preset, tempo, video, videoAm, start, by, levels, levelsAm, levelStarts, entries }: LessonInfo & { entries: [notation: string, syllables: string[]][] }): Lesson {
  const lines = parseNotation(entries.map(([notation]) => notation).join("\n"));
  const lyrics = entries.map(([, syls]) => syls);
  return {
    id,
    title,
    geez,
    kind: "Score",
    ...(preset ? { preset } : {}),
    tempo,
    ...(video ? { video } : {}),
    ...(videoAm ? { videoAm } : {}),
    ...(start != null ? { start } : {}),
    ...(by ? { by } : {}),
    ...(levels ? { levels } : {}),
    ...(levelsAm ? { levelsAm } : {}),
    ...(levelStarts ? { levelStarts } : {}),
    lines,
    lyrics,
  };
}

const TEW_A = "423 - 224 - 422 - 222";
const TEW_B = "423 - 115 - 113 - 224 - 422 - 222";
const ABA_A = "23 - 15 - 15 - 1555 - 11";
const ABA_B = "23 - 15 - 31 - 113 - 242 - 45";
const ABA_C = "231 - 131 - 13 - 242";
const YIBEL_A = "142 - 45142 - 22";
const YIBEL_B = "142 - 45131 - 32";
const YIBEL_C = "315 - 13542 - 22";
const OF_A1 = "2324 - 13 - 13";
const OF_A2 = "15423 - 132 - 4";
const OF_B1 = "42 - 45 - 13 - 13";
const OF_B2 = "1542 - 42";
const SELAM_A = "4245 313 15423 312 45";
const SELAM_B = "4245 313 15442 222";
const KOTERA_A = "423 224 542 222";
const KOTERA_B = "423 115 113 224 542 222";
const HODE_R = "42 131 42 131";
const HODE_A = "4245 313 15423 312";
const HODE_B = "4245 313 15442 222";

export const lessons: Lesson[] = [
  ...nigatSongs.map(song => ({
    ...song,
    title: latinAlias(song.geez).replace(/\b\w/g, char => char.toUpperCase()),
    kind: "Score",
    by: song.by === "Nigat Systems" ? song.by : `${song.by} · Nigat Systems`,
    lines: parseNotation(song.notes),
  })),
  buildExercise({
    id: "temesgen-finger-training",
    title: "Finger Training",
    geez: "የጣቶች ልምምድ",
    preset: "anchihoye",
    tempo: 72,
    video: "tKSmii_UIhY",
    videoAm: "BVWkeJar7e8",
    by: "Temesgen",
    items: [
      ["One finger", "አንድ ጣት", "222 333 111 555 444 222"],
      ["Two fingers", "ሁለት ጣቶች", "23 23 23 31 31 31 15 15 15\n54 54 54 42 42 42"],
      ["Three fingers", "ሦስት ጣቶች", "231 231 231 315 315 315\n154 154 154 542 542 542"],
      ["Four fingers", "አራት ጣቶች", "2315 2315 2315 3154 3154 3154\n1542 1542 1542"],
      ["Five fingers", "አምስት ጣቶች", "23154 23154 23154\n31542 31542 31542"],
    ],
  }),
  buildExercise({
    id: "temesgen-scale-exercises",
    title: "Scale Exercises",
    geez: "ቅኝቱን መጫወት",
    preset: "anchihoye",
    tempo: 80,
    video: "FkJA7O9l-50",
    videoAm: "PRzXk2JReAg",
    by: "Temesgen",
    items: [
      ["Anchihoye scale", "የአንቺሆዬ ቅኝት", "231542\n245132"],
      ["Pattern 1 · Doubled", "የቅኝት ቅደም ተከተል አንድ", "22 33 11 55 44 22\n22 44 55 11 33 22"],
      ["Pattern 2 · Four-note climb", "የቅኝት ቅደም ተከተል ሁለት", "2231 3315 1154 5542"],
    ],
  }),
  buildExercise({
    id: "practice",
    title: "General finger drills",
    geez: "አጠቃላይ የጣት መልመጃ",
    tempo: 96,
    items: practiceLevels,
  }),
  buildExercise({
    id: "cadences",
    title: "Prayer cadences",
    geez: "የጸሎት ድርደራ",
    tempo: 72,
    items: cadenceLevels,
  }),
  buildScore({
    id: "tew",
    title: "Tew Simagn Hageray",
    geez: "ተው ስማኝ ሀገሬ",
    preset: "anchihoye",
    tempo: 78,
    video: "tHe0YP1RwBI",
    videoAm: "JGln7yLlmRI",
    by: "Temesgen",
    levels: [
      "Part 1 · Refrain",
      "Part 2 · Extended Refrain",
      "Verse 1",
      "Verse 2",
      "Refrain",
      "Verse 3",
      "Verse 4",
      "Verse 5",
      "Closing Refrain",
    ],
    levelsAm: [
      "ክፍል 1 · አዝማች",
      "ክፍል 2 · ረዥም አዝማች",
      "ስንኝ 1",
      "ስንኝ 2",
      "አዝማች",
      "ስንኝ 3",
      "ስንኝ 4",
      "ስንኝ 5",
      "መዝጊያ አዝማች",
    ],
    levelStarts: [0, 1, 2, 4, 6, 7, 9, 11, 13],
    entries: [
      [TEW_A, ["ተው", "ስ", "ማኝ", "ሀ", "ገ", "ሬ", "ኧረ", "ስ", "ማኝ", "ሀ", "ገ", "ሬ"]],
      [TEW_B, ["ተው", "ስ", "ማኝ", "ሀ", "ገ", "ሬ", "ኧረ", "ስ", "ማኝ", "ሀ", "ገ", "ሬ", "ተው", "ስ", "ማኝ", "ሀ", "ገ", "ሬ"]],
      [TEW_A, ["ሠ", "ር", "ቼ", "ሠ", "ር", "ቼ", "አ", "ዳ", "ራሽ", "ከ", "ል", "ፍኝ"]],
      [TEW_A, ["በ", "ማ", "ለ", "ቂያው", "ጊ", "ዜ", "ላ", "ፈር", "ሰው", "ሆን", "ኩኝ", ""]],
      [TEW_A, ["እስ", "ከ", "ዛው", "ድ", "ረስ", "ነው", "ሲ", "ሶ", "ማ", "ረ", "ሳ", "ችን"]],
      [TEW_A, ["እን", "ገ", "ባው", "የ", "ለም", "ወይ", "በ", "የ", "መ", "ሬ", "ታ", "ችን"]],
      [TEW_B, ["ተው", "ስ", "ማኝ", "ሀ", "ገ", "ሬ", "ኧረ", "ስ", "ማኝ", "ሀ", "ገ", "ሬ", "ተው", "ስ", "ማኝ", "ሀ", "ገ", "ሬ"]],
      [TEW_A, ["መ", "ለስ", "ቀ", "ለስ", "ብ", "ላ", "አ", "የ", "ችው", "ቀ", "ሚ", "ሷን"]],
      [TEW_A, ["እ", "ረ", "ሳ", "ች", "ው", "ና", "ካ", "ፈር", "መ", "ለ", "ወ", "ሷን"]],
      [TEW_A, ["ሸን", "በ", "ቆ", "ግድ", "ግ", "ዳ", "ማ", "ገር", "ከ", "መ", "ቁ", "ረጥ"]],
      [TEW_A, ["ማ", "ዘን", "ቤት", "ይ", "ሠ", "ራል", "የ", "ማ", "ይ", "ና", "ወጥ", ""]],
      [TEW_A, ["ሰው", "ከ", "ሶ", "ኛል", "አ", "ሉ", "ቆ", "ሞ", "አ", "ደ", "ባ", "ባይ"]],
      [TEW_A, ["እው", "ነት", "ነውር", "ሆ", "ኖ", "", "ሊ", "ያስ", "ቀ", "ጣኝ", "ነው", "ወይ"]],
      [TEW_B, ["ተው", "ስ", "ማኝ", "ሀ", "ገ", "ሬ", "ኧረ", "ስ", "ማኝ", "ሀ", "ገ", "ሬ", "ተው", "ስ", "ማኝ", "ሀ", "ገ", "ሬ"]],
    ],
  }),
  buildScore({
    id: "aba",
    title: "Aba Gragn",
    geez: "አባ ግራኝ",
    preset: "anchihoye",
    tempo: 76,
    video: "jbWP-bsRoLM",
    videoAm: "ttcSyIi5-No",
    by: "Temesgen",
    levels: ["Stanza 1", "Stanza 2", "Stanza 3", "Stanza 4", "Stanza 5"],
    levelsAm: ["ስንኝ 1", "ስንኝ 2", "ስንኝ 3", "ስንኝ 4", "ስንኝ 5"],
    levelStarts: [0, 3, 6, 9, 12],
    entries: [
      [ABA_A, ["አ", "ባ", "ግ", "ራኝ", "ሞ", "ተ", "የ", "ሆ", "ዴ", "ወ", "ዳጅ", ""]],
      [ABA_B, ["የ", "ሚያ", "በ", "ላኝ", "ጮ", "ማ", "የ", "ሚያ", "ጠ", "ጣኝ", "ጠጅ", "", "", ""]],
      [ABA_C, ["እ", "ኔ", "መ", "ዩ", "ቱር", "ክን", "ባይ", "የም", "ሸሽ", "ነኝ", "ወይ"]],
      [ABA_A, ["ታ", "ጠቅ", "ብ", "ሎ", "ፈ", "ረስ", "ካ", "ሳ", "ብ", "ሎ", "ስም", ""]],
      [ABA_B, ["ዐርብ", "ዐርብ", "ይ", "ሸ", "በ", "ራል", "ኢ", "የ", "ሩ", "ሳ", "ሌም", "", "", ""]],
      [ABA_C, ["እ", "ኔ", "መ", "ዩ", "ቱር", "ክን", "ባይ", "የም", "ሸሽ", "ነኝ", "ወይ"]],
      [ABA_A, ["ፈ", "ረ", "ሱ", "አ", "ባ", "ታ", "ጠቅ", "ስ", "ሙ", "ቴ", "ዎድ", "ሮስ"]],
      [ABA_B, ["ጠ", "ላት", "የ", "ሚ", "በ", "ትን", "እን", "ደ", "ዐው", "ሎ", "ን", "ፋስ", "", ""]],
      [ABA_C, ["እ", "ኔ", "መ", "ዩ", "ቱር", "ክን", "ባይ", "የም", "ሸሽ", "ነኝ", "ወይ"]],
      [ABA_A, ["መቅ", "ደ", "ላ", "አ", "ፋ", "ፉ", "ጩ", "ኸት", "በ", "ረ", "ከ", "ተ"]],
      [ABA_B, ["የ", "ሴ", "ቱን", "አ", "ናው", "ቅም", "ወንድ", "አንድ", "ሰው", "ሞ", "ተ", "", "", ""]],
      [ABA_C, ["እ", "ኔ", "መ", "ዩ", "ቱር", "ክን", "ባይ", "የም", "ሸሽ", "ነኝ", "ወይ"]],
      [ABA_A, ["ገ", "ደልን", "እን", "ዳይ", "ሉ", "", "ሞ", "ተው", "አ", "ገ", "ኟ", "ቸው"]],
      [ABA_B, ["ማ", "ረክን", "እን", "ዳይ", "ሉ", "ሰው", "የ", "ለ", "በ", "እ", "ጃ", "ቸው", "", ""]],
      [ABA_C, ["እ", "ኔ", "መ", "ዩ", "ቱር", "ክን", "ባይ", "የም", "ሸሽ", "ነኝ", "ወይ"]],
    ],
  }),
  buildScore({
    id: "yibel",
    title: "Yibellahalla",
    geez: "ይበላሃላ",
    preset: "anchihoye",
    tempo: 78,
    video: "qTC60J0T5go",
    videoAm: "UKsMxpoz-M0",
    by: "Temesgen",
    levels: ["Stanza 1", "Stanza 2", "Stanza 3", "Stanza 4", "Stanza 5"],
    levelsAm: ["ስንኝ 1", "ስንኝ 2", "ስንኝ 3", "ስንኝ 4", "ስንኝ 5"],
    levelStarts: [0, 3, 6, 9, 12],
    entries: [
      [YIBEL_A, ["ይ", "በ", "ላ", "ሃ", "ላ", "ይ", "በ", "ላ", "ሃ", "ላ"]],
      [YIBEL_B, ["አን", "ተ", "ንም", "መ", "ሬት", "ይ", "በ", "ላ", "ሃ", "ላ"]],
      [YIBEL_C, ["አን", "ተ", "ንም", "አ", "ፈር", "ይ", "በ", "ላ", "ሃ", "ላ"]],
      [YIBEL_A, ["እን", "ደ", "ሞኝ", "ሰው", "", "እን", "ደ", "ተ", "ላ", "ላ"]],
      [YIBEL_B, ["ሞ", "ኜ", "ተ", "ላ", "ሌ", "ሞ", "ኜ", "ተ", "ላ", "ሌ"]],
      [YIBEL_C, ["ይ", "ደ", "ላህ", "መስ", "ሎህ", "ነ", "ገን", "ደ", "ዛ", "ሬ"]],
      [YIBEL_A, ["ንስ", "ሐን", "ት", "ተህ", "", "ተ", "በ", "ላህ", "አው", "ሬ"]],
      [YIBEL_B, ["በ", "ላው", "አ", "ፈር", "", "በ", "ላው", "አ", "ፈር", ""]],
      [YIBEL_C, ["ያ", "ንን", "አን", "ገት", "", "ያ", "ንን", "እ", "ግር", ""]],
      [YIBEL_A, ["አን", "ቺ", "ንም", "አ", "ፈር", "ይ", "በ", "ላ", "ሻ", "ላ"]],
      [YIBEL_B, ["በ", "ላው", "መ", "ረ", "ሬ", "በ", "ላው", "መ", "ረ", "ሬ"]],
      [YIBEL_C, ["ያ", "ንን", "የ", "ዋህ", "ሰው", "ያ", "ንን", "ገ", "በ", "ሬ"]],
      [YIBEL_A, ["ያ", "ንን", "ታ", "ሪክ", "", "ያ", "ንን", "ዘ", "መን", ""]],
      [YIBEL_B, ["ያ", "ንን", "ባ", "ህል", "", "ያ", "ንን", "ፍ", "ቅር", ""]],
      [YIBEL_C, ["አን", "ተ", "ንም", "አ", "ፈር", "ይ", "በ", "ላ", "ሃ", "ላ"]],
    ],
  }),
  buildScore({
    id: "our-father",
    title: "Our Father (Temesgen)",
    geez: "አባታችን · ተመስገን",
    preset: "anchihoye",
    tempo: 74,
    video: "_d_7cLm87WA",
    videoAm: "OLWhJKBetqQ",
    by: "Temesgen",
    levels: ["Verse 1", "Verse 2", "Verse 3", "Verse 4", "Verse 5", "Verse 6", "Verse 7", "Verse 8", "Verse 9"],
    levelsAm: ["ክፍል 1", "ክፍል 2", "ክፍል 3", "ክፍል 4", "ክፍል 5", "ክፍል 6", "ክፍል 7", "ክፍል 8", "ክፍል 9"],
    levelStarts: [0, 4, 8, 12, 16, 20, 24, 28, 32],
    entries: [
      [OF_A1, ["አ", "ባ", "ታ", "ችን", "", "", "", ""]],
      [OF_A2, ["በ", "ሰ", "ማ", "ያት", "ላይ", "ያ", "ለ", "ህ", ""]],
      [OF_B1, ["ተ", "ለ", "ይ", "ቶ", "", "", "", ""]],
      [OF_B2, ["ይ", "መስ", "ገን", "ክ", "ቡር", "ስምህ"]],
      [OF_A1, ["መን", "ግሥ", "ት", "ህን", "", "", "", ""]],
      [OF_A2, ["የ", "ምን", "ፈ", "ል", "ጋት", "ከ", "ጥን", "ቱ", ""]],
      [OF_B1, ["በ", "ል", "ጅ", "ነት", "ትም", "ጣ", "", ""]],
      [OF_B2, ["ት", "ሰ", "ጠን", "አ", "ቤ", "ቱ"]],
      [OF_A1, ["ፈ", "ቃ", "ድ", "ህም", "", "", "", ""]],
      [OF_A2, ["ይህ", "እን", "ዲ", "ደ", "ረግ", "ይ", "ሁን", "", ""]],
      [OF_B1, ["በ", "ሰ", "ማ", "ይም", "ሞ", "ተን", "", ""]],
      [OF_B2, ["ተ", "ነሥ", "ተን", "ከ", "ደ", "ይን"]],
      [OF_A1, ["እን", "ድን", "ኖር", "", "", "", "", ""]],
      [OF_A2, ["ምስ", "ጋ", "ናህ", "ም", "ግብ", "ሆ", "ኖን", "", ""]],
      [OF_B1, ["ዛ", "ሬም", "በ", "ምድር", "በ", "ሥ", "ጋ", ""]],
      [OF_B2, ["ሕይ", "ወት", "ሳ", "ለን", "", ""]],
      [OF_A1, ["ምግ", "ባ", "ች", "ንን", "", "", "", ""]],
      [OF_A2, ["በ", "የዕ", "ለ", "ቱ", "አው", "ቀህ", "ስ", "ጠን", ""]],
      [OF_B1, ["ይ", "ቅር", "በ", "ለን", "", "", "", ""]],
      [OF_B2, ["የ", "በ", "ደልን", "ህን", "ነ", "ገር"]],
      [OF_A1, ["ወን", "ድ", "ማ", "ችን", "", "", "", ""]],
      [OF_A2, ["የ", "በ", "ደ", "ለ", "ንም", "ቢ", "ኖር", "", ""]],
      [OF_B1, ["እን", "ዳቅ", "ማ", "ችን", "እ", "ኛም", "", ""]],
      [OF_B2, ["እን", "ድ", "ንል", "ይ", "ቅር", ""]],
      [OF_A1, ["ከ", "ገ", "ሃ", "ነም", "", "", "", ""]],
      [OF_A2, ["ከ", "ክ", "ፉ", "ሁ", "ሉ", "መ", "ዓት", "", ""]],
      [OF_B1, ["አ", "ት", "ጣ", "ለን", "አድ", "ነን", "", ""]],
      [OF_B2, ["እን", "ጂ", "ከ", "ሞት", "", ""]],
      [OF_A1, ["ይ", "ህች", "መን", "ግሥት", "", "", "", ""]],
      [OF_A2, ["የ", "ማ", "ያ", "ገ", "ኛት", "ህል", "ፈት", "", ""]],
      [OF_B1, ["ጌት", "ነ", "ትም", "ከ", "ሀ", "ሊ", "ነ", "ትም"]],
      [OF_B2, ["ክብ", "ርም", "ና", "ቸ", "ው", "ና"]],
      [OF_A1, ["የ", "አን", "ተ", "ገን", "ዘ", "ቦች", "", ""]],
      [OF_A2, ["ሁ", "ሉም", "ለ", "ዓ", "ለም", "", "", "", ""]],
      [OF_B1, ["ወ", "ለ", "ዓ", "ለም", "", "", "", ""]],
      [OF_B2, ["ዓ", "ለም", "አ", "ሜን", "", ""]],
    ],
  }),
  buildScore({
    id: "abatachin",
    title: "Abatachin (Selamta)",
    geez: "አባታችን · ሰላምታ",
    preset: "selamta",
    tempo: 76,
    video: "8ZBqBnuRlBQ",
    start: 34,
    by: "Memhir Sibhat Alemu Aga",
    entries: [
      [SELAM_A, ["አ", "ባ", "ታ", "ችን", "", "", "", "በ", "ሰ", "ማ", "ያት", "ላይ", "ያ", "ለ", "ህ", "", ""]],
      [SELAM_B, ["ተ", "ለ", "ይ", "ቶ", "", "", "", "ይ", "መስ", "ገን", "ክ", "ቡር", "ስ", "ምህ", ""]],
      [SELAM_A, ["መን", "ግሥ", "ት", "ህን", "", "", "", "የ", "ምን", "ፈ", "ል", "ጋት", "ከ", "ጥን", "ቱ", "", ""]],
      [SELAM_B, ["በ", "ል", "ጅ", "ነት", "", "", "", "ትም", "ጣ", "ት", "ሰ", "ጠን", "አ", "ቤ", "ቱ"]],
      [SELAM_A, ["ፈ", "ቃ", "ድ", "ህም", "", "", "", "ይህ", "እን", "ዲ", "ደ", "ረግ", "ይ", "ሁን", "", "", ""]],
      [SELAM_B, ["በ", "ሰ", "ማ", "ይም", "", "", "", "ሞ", "ተን", "ተ", "ነሥ", "ተን", "ከ", "ደ", "ይን"]],
      [SELAM_A, ["እን", "ድን", "ኖር", "", "", "", "", "ምስ", "ጋ", "ናህ", "ም", "ግብ", "ሆ", "ኖን", "", "", ""]],
      [SELAM_B, ["ዛ", "ሬም", "በ", "ምድር", "", "", "", "በ", "ሥ", "ጋ", "ሕይ", "ወት", "ሳ", "ለን", ""]],
      [SELAM_A, ["ምግ", "ባ", "ች", "ንን", "", "", "", "በ", "የዕ", "ለ", "ቱ", "አው", "ቀህ", "ስ", "ጠን", "", ""]],
      [SELAM_B, ["ይ", "ቅር", "በ", "ለን", "", "", "", "የ", "በ", "ደል", "ን", "ህን", "ነ", "ገር", ""]],
      [SELAM_A, ["ወን", "ድ", "ማ", "ችን", "", "", "", "የ", "በ", "ደ", "ለ", "ንም", "ቢ", "ኖር", "", "", ""]],
      [SELAM_B, ["እን", "ዳቅ", "ማ", "ችን", "", "", "", "እ", "ኛም", "እን", "ድ", "ንል", "ይ", "ቅር", ""]],
      [SELAM_A, ["ከ", "ገ", "ሃ", "ነም", "", "", "", "ከ", "ክ", "ፉ", "ሁ", "ሉ", "መ", "ዓት", "", "", ""]],
      [SELAM_B, ["አ", "ት", "ጣ", "ለን", "", "", "", "አ", "ድ", "ነን", "እን", "ጂ", "ከ", "ሞት", ""]],
      [SELAM_A, ["ይ", "ህች", "መን", "ግሥት", "", "", "", "የ", "ማ", "ያ", "ገ", "ኛት", "ህል", "ፈት", "", "", ""]],
      [SELAM_B, ["ጌ", "ት", "ነ", "ትም", "", "", "", "ከ", "ሀ", "ሊ", "ነ", "ትም", "ክ", "ብ", "ርም"]],
      [SELAM_A, ["ና", "ቸ", "ው", "ና", "", "", "", "የ", "አን", "ተ", "ገን", "ዘ", "ቦች", "ሁ", "ሉም", "", ""]],
      [SELAM_B, ["ለ", "ዓ", "ለም", "", "", "", "", "ወ", "ለ", "ዓ", "ለም", "ዓ", "ለም", "አ", "ሜን"]],
    ],
  }),
  buildScore({
    id: "fikirna",
    title: "Fikirna Selamin",
    geez: "ፍቅርና ሰላምን",
    preset: "selamta",
    tempo: 72,
    video: "EbtZZpCVuI8",
    by: "ማህበረ ቅዱሳን የባ/ዳር ማዕከል",
    entries: [
      [KOTERA_A, ["ፍ", "ቅር", "ና", "ሰ", "ላ", "ምን", "ታ", "ፈ", "ራ", "ለች", "ጾም", ""]],
      [KOTERA_B, ["ፍ", "ጻ", "ሜ", "የ", "ሌ", "ለው", "", "", "", "", "", "", "እስ", "ከ", "ዘ", "ለ", "ዓ", "ለም"]],
      [KOTERA_A, ["የ", "ጾም", "ንም", "ፍ", "ሬ", "", "ሁ", "ላ", "ችን", "አው", "ቀን", ""]],
      [KOTERA_B, ["በ", "ጸ", "ሎት", "እን", "ት", "ጋ", "", "", "", "", "", "", "ፍ", "ሬው", "አይ", "ለ", "ፈን", ""]],
      [KOTERA_A, ["አም", "ላክ", "ተ", "ፈ", "ተ", "ነ", "በ", "ክ", "ፉ", "ጠ", "ላት", ""]],
      [KOTERA_B, ["ጾ", "ምን", "ሊ", "መ", "ሠ", "ርት", "", "", "", "", "", "", "ስ", "ለ", "እ", "ኛ", "ሕይ", "ወት"]],
      [KOTERA_A, ["አም", "ላክ", "ተ", "ሸ", "ከ", "መ", "ሕ", "መ", "ማ", "ች", "ንን", ""]],
      [KOTERA_B, ["የ", "ሕይ", "ወ", "ትን", "ው", "ኃ", "", "", "", "", "", "", "ከ", "ጎ", "ኑ", "ሰ", "ጠን", ""]],
      [KOTERA_A, ["ሕዝ", "ቦ", "ች", "ህን", "ጠ", "ብቅ", "ከ", "ክ", "ፉ", "ፈ", "ተ", "ና"]],
      [KOTERA_B, ["ቅ", "ዱስ", "አም", "ላ", "ካ", "ችን", "", "", "", "", "", "", "ኃይ", "ላ", "ችን", "ነህ", "ና", ""]],
    ],
  }),
  buildScore({
    id: "hode-limed",
    title: "Hode Limed",
    geez: "ሆዴ ልመድ",
    preset: "selamta",
    tempo: 74,
    by: "Traditional · Selamta kotera",
    entries: [
      [HODE_R, ["ሆ", "ዴ", "ል", "መድ", "", "የ", "ለ", "ህም", "ዘ", "መድ"]],
      [HODE_R, ["ሆ", "ዴ", "ሁን", "ዋ", "ሻ", "የ", "ለህም", "መ", "ሸ", "ሻ"]],
      [HODE_A, ["ሆ", "ዴ", "ባ", "ክህ", "ና", "ቃት", "", "እር", "ሳት", "ይ", "ህ", "ችን", "ዓ", "ለም", ""]],
      [HODE_B, ["በ", "አም", "ላ", "ክህ", "ተ", "ማ", "መን", "ታ", "ማኝ", "ነው", "ዘ", "ላ", "ለም", "", ""]],
      [HODE_A, ["ዓ", "ለም", "አት", "ጠቅም", "", "", "", "ሆ", "ዴ", "ል", "መድ", "ባ", "ክህ", "", ""]],
      [HODE_B, ["ጌ", "ታ", "ህን", "", "ተ", "ማ", "መን", "እር", "ሱ", "ነው", "ዘ", "መ", "ድህ", "", ""]],
      [HODE_R, ["ሆ", "ዴ", "ል", "መድ", "", "የ", "ለ", "ህም", "ዘ", "መድ"]],
      [HODE_A, ["ኧረ", "ዓ", "ለም", "ለ", "ም", "ኔ", "", "ጓ", "ዟ", "ም", "ኔ", "ሆ", "ኖ", "", ""]],
      [HODE_B, ["መ", "ሄ", "ዳ", "ችን", "ላይ", "ቀር", "", "ነ", "ገ", "ስ", "ን", "ጠ", "ራ", "", ""]],
      [HODE_A, ["ወ", "ደ", "ማን", "ቀር", "በት", "", "", "የ", "መ", "ለ", "የት", "ጎ", "ራ", "", ""]],
      [HODE_B, ["አስ", "ከት", "ለን", "ላን", "ሄድ", "", "", "የ", "ዚ", "ህን", "ዓ", "ለም", "ሥ", "ራ", ""]],
      [HODE_A, ["የ", "ም", "ቀ", "በር", "በት", "", "", "ጉድ", "ጓ", "ዱ", "ተ", "ም", "ሶ", "", ""]],
      [HODE_B, ["ለቅ", "ሶ", "ዬን", "", "", "", "", "አ", "ላ", "የ", "ዓይ", "ኑን", "ጨ", "ፍ", "ኖ"]],
      [HODE_A, ["ጠ", "ላት", "ሰል", "ጥ", "ኖ", "ብኝ", "", "ከ", "ሞት", "አ", "ፋፍ", "ቆ", "ሜ", "", ""]],
      [HODE_B, ["ጩ", "ኸ", "ቴን", "", "", "", "", "አል", "ሰ", "ማኝ", "ጆ", "ሮ", "ውን", "ደፍ", "ኖ"]],
      [HODE_R, ["ሆ", "ዴ", "ል", "መድ", "", "የ", "ለ", "ህም", "ዘ", "መድ"]],
      [HODE_R, ["ሆ", "ዴ", "ሁን", "ዋ", "ሻ", "የ", "ለህም", "መ", "ሸ", "ሻ"]],
    ],
  }),
  buildScore({
    id: "begetesemani",
    title: "Begetesemani",
    geez: "በጌቴ ሴማኒ",
    preset: "selamta",
    tempo: 72,
    by: "Traditional · Selamta kotera",
    entries: [
      [KOTERA_A, ["በ", "ጌ", "ቴ", "ሴ", "ማ", "ኒ", "በ", "አት", "ክል", "ቱ", "ቦ", "ታ"]],
      [KOTERA_B, ["ለ", "ኛ", "ሲል", "ጌ", "ታ", "ችን", "", "", "", "በ", "ዓ", "ለም", "ተን", "ገ", "ላ", "ታ", "", ""]],
      [KOTERA_A, ["አ", "ዳም", "ና", "ሔ", "ዋን", "", "ባ", "ጠ", "ፉት", "ጥ", "ፋት", ""]],
      [KOTERA_B, ["ለ", "እ", "ኛም", "ነ", "በ", "ረ", "ብን", "", "", "", "", "", "የ", "ዘ", "ላ", "ለም", "ሞት", ""]],
      [KOTERA_A, ["መስ", "ቀል", "ተ", "ሸ", "ክ", "ሞ", "ሲ", "ወ", "ጣ", "ተ", "ራ", "ራ"]],
      [KOTERA_B, ["ይ", "ገር", "ፉት", "ነ", "በ", "ረ", "", "", "", "", "", "", "ሁ", "ሉም", "በ", "የ", "ተ", "ራ"]],
      [KOTERA_A, ["ድን", "ግል", "አል", "ቻ", "ለ", "ችም", "እን", "ባ", "ዋን", "ልት", "ገ", "ታ"]],
      [KOTERA_B, ["እ", "ያ", "የች", "በ", "መስ", "ቀል", "", "", "", "", "", "", "ል", "ጇ", "ሲን", "ገ", "ላ", "ታ"]],
      [KOTERA_A, ["በ", "አም", "ላክ", "ነ", "ቱ", "", "ሳይ", "ፈር", "ድ", "ባ", "ቸው", ""]],
      [KOTERA_B, ["እን", "ዲህ", "ሲል", "ጸ", "ለ", "የ", "", "", "", "", "", "", "አ", "ባት", "ሆይ", "ማ", "ራ", "ቸው"]],
      [KOTERA_A, ["በ", "ረ", "ቂቅ", "ሥል", "ጣ", "ኑ", "ሁ", "ሉን", "የ", "ፈ", "ጠ", "ረ"]],
      [KOTERA_B, ["በ", "ሰው", "እጅ", "ተ", "ገር", "ፎ", "", "", "", "", "", "", "ሞ", "ቶ", "ተ", "ቀ", "በ", "ረ"]],
      [KOTERA_A, ["ፍቅ", "ሩን", "የ", "ገ", "ለ", "ጸው", "ተ", "ወል", "ዶ", "በ", "ሥ", "ጋ"]],
      [KOTERA_B, ["ኢ", "የ", "ሱስ", "ጌ", "ታ", "ነው", "", "", "", "", "", "", "አል", "ፋ", "ና", "ኦ", "ሜ", "ጋ"]],
      [KOTERA_A, ["በ", "መስ", "ቀል", "ተ", "ሰቅ", "ሎ", "እን", "ዲያ", "እየ", "ቃ", "ተ", "ተ"]],
      [KOTERA_B, ["ዓ", "ለ", "ምን", "ለ", "ማ", "ዳን", "", "", "", "", "", "", "የ", "ማይ", "ሞ", "ተው", "ሞ", "ተ"]],
      [KOTERA_A, ["ከ", "ሞት", "ሊ", "ታ", "ደ", "ገን", "በ", "መ", "ጣ", "ልን", "ፈጥ", "ኖ"]],
      [KOTERA_B, ["መስ", "ቀል", "አ", "ሸ", "ከ", "ሙት", "", "", "", "", "", "", "ው", "ለ", "ታው", "ይህ", "ሆ", "ኖ"]],
      [KOTERA_A, ["መ", "ከ", "ራ", "ውን", "ሳ", "ስብ", "ሳስ", "ታ", "ውስ", "ቀ", "ኑን", ""]],
      [KOTERA_B, ["ይ", "ቆስ", "ላል", "ይ", "ደ", "ማል", "", "", "", "", "", "", "ል", "ቤ", "በ", "ሐ", "ዘን", ""]],
      [KOTERA_A, ["ም", "ነው", "አ", "ያ", "ሳ", "ዝን", "የ", "አይ", "ሁድ", "ክ", "ፋት", ""]],
      [KOTERA_B, ["የ", "ዝ", "ና", "ቡን", "ጌ", "ታ", "", "", "", "", "", "", "ው", "ኃ", "ሲ", "ነፍ", "ጉት", ""]],
      [KOTERA_A, ["አ", "ዬ", "ጉድ", "አ", "ዬ", "ጉድ", "ዓ", "ለም", "የ", "ኋ", "ላሽ", ""]],
      [KOTERA_B, ["መድ", "ኃ", "ኒት", "ክርስ", "ቶስ", "", "", "", "", "", "", "", "በ", "ግፍ", "ሞ", "ተ", "ብሽ", ""]],
    ],
  }),
  buildScore({
    id: "selam-leki",
    title: "Selam Leki",
    geez: "ሰላም ለኪ",
    preset: "selamta",
    tempo: 72,
    by: "Traditional · Selamta kotera",
    entries: [
      [SELAM_A, ["ሰ", "ላም", "ለ", "ኪ", "", "", "", "ብ", "ሎ", "በ", "ሰ", "ጠሽ", "ሰ", "ላም", "ታ", "", ""]],
      [SELAM_B, ["እ", "ኔ", "ባ", "ሪያሽ", "", "", "", "ልብ", "ሴን", "ስ", "ታ", "ጠቅ", "ስ", "ፈ", "ታ"]],
      [SELAM_A, ["ሰ", "ላም", "ል", "ልሽ", "", "", "", "ይ", "ገ", "ባ", "ኛል", "ጠ", "ዋት", "ማ", "ታ", "", ""]],
      [SELAM_B, ["ማር", "ያም", "ሆይ", "", "", "", "", "እ", "መ", "ቤ", "ቴ", "ሆይ", "ድን", "ግል", ""]],
      [SELAM_A, ["በ", "ሥ", "ጋ", "ሽም", "", "", "", "በ", "ህ", "ሊ", "ና", "ሽም", "ድን", "ግል", "", "", ""]],
      [SELAM_B, ["የ", "አ", "ሸ", "ና", "ፊ", "", "", "የግ", "ዚ", "አብ", "ሔር", "እ", "ናት", "ድን", "ግል"]],
      [SELAM_A, ["እን", "ዳ", "ለሽ", "", "", "", "", "ቅ", "ዱስ", "ገብ", "ር", "ኤል", "ሰ", "ላም", "", "", ""]],
      [SELAM_B, ["ሰ", "ላም", "ለ", "ኪ", "", "", "", "እን", "ደር", "ሱ", "ሁ", "ሉ", "እ", "ኔም", ""]],
      [SELAM_A, ["የ", "ሌ", "ለ", "ብሽ", "", "", "", "የ", "ነፍስ", "የ", "ሥ", "ጋ", "መር", "ገም", "", "", ""]],
      [SELAM_B, ["ብ", "ሩክ", "ነው", "", "", "", "", "የ", "ማ", "ሕ", "ፀ", "ንሽ", "ፍ", "ሬም", ""]],
      [SELAM_A, ["እን", "ደ", "ቀድ", "ሞው", "", "", "", "ብ", "ሩክ", "አም", "ላክ", "ነው", "ዛ", "ሬም", "", "", ""]],
      [SELAM_B, ["አም", "ስት", "ሺህ", "ከ", "አም", "ስት", "", "መ", "ቶ", "ዘ", "መን", "ሲ", "ፈ", "ፀም", ""]],
      [SELAM_A, ["አ", "ዳ", "ምም", "", "", "", "", "በ", "ሲ", "ኦል", "ሲ", "ኖር", "ተ", "ቀብ", "ሮ", "", ""]],
      [SELAM_B, ["አ", "ዳ", "ነው", "", "", "", "", "ሞ", "ቱን", "በ", "ሞ", "ቱ", "ቀ", "ይ", "ሮ"]],
      [SELAM_A, ["በ", "አ", "ባ", "ታ", "ችን", "", "", "በ", "አ", "ዳም", "ጥ", "ፋት", "በ", "ደል", "", "", ""]],
      [SELAM_B, ["ገብ", "ተን", "ነ", "በር", "", "", "", "እ", "ኛ", "ሁ", "ላ", "ችን", "ሲ", "ኦል", ""]],
      [SELAM_A, ["ለ", "ም", "ኚ", "ልን", "", "", "", "ሳት", "ሰ", "ለ", "ቺ", "ጠ", "ዋት", "ማ", "ታ", "", ""]],
      [SELAM_B, ["ውድ", "ል", "ጅሽ", "", "", "", "", "እን", "ዲ", "ያ", "ደርግ", "ልን", "ይ", "ቅር", "ታ"]],
      [SELAM_A, ["ስብ", "ሐት", "ለ", "አብ", "", "", "", "ወ", "ወልድ", "ወ", "መን", "ፈስ", "ቅ", "ዱስ", "", "", ""]],
      [SELAM_B, ["ለ", "ዓ", "ለም", "", "", "", "", "እስ", "ከ", "ዘ", "ለ", "ዓ", "ለም", "ድ", "ረስ"]],
    ],
  }),
  {
    id: "temesgen-intro",
    title: "01 · Introduction",
    geez: "ማስተዋወቂያ",
    kind: "Video",
    preset: "anchihoye",
    video: "DykDffdo8yk",
    videoAm: "kOM4lmXR3j8",
    by: "Temesgen",
    lines: null,
  },
  {
    id: "temesgen-essentials",
    title: "02 · Essentials",
    geez: "መሠረታዊ ትምህርት",
    kind: "Video",
    preset: "anchihoye",
    video: "HMddL_qlvPU",
    videoAm: "GEmQSDh5U_w",
    by: "Temesgen",
    lines: null,
  },
  {
    id: "temesgen-theory",
    title: "03 · Theory & Tuning",
    geez: "ንድፈ ሐሳብ እና ቅኝት",
    kind: "Video",
    preset: "anchihoye",
    video: "nvP3wn2F17I",
    videoAm: "VSMCAJ4_njQ",
    by: "Temesgen",
    lines: null,
  },
  {
    id: "temesgen-ornamentation",
    title: "10 · Ornamentation",
    geez: "ቅላጼ",
    kind: "Video",
    preset: "anchihoye",
    video: "qWI8Q-65Itc",
    videoAm: "sCm4v5g4Sjg",
    by: "Temesgen",
    lines: null,
  },
  {
    id: "temesgen-perf-our-father",
    title: "11 · Performance: Our Father",
    geez: "አባታችን · አቀራረብ",
    kind: "Video",
    preset: "anchihoye",
    video: "nkvC8ft8z5g",
    by: "Temesgen",
    lines: null,
  },
  {
    id: "temesgen-perf-qidoos",
    title: "12 · Performance: Qidoos",
    geez: "ቅዱስ ቅዱስ · አቀራረብ",
    kind: "Video",
    preset: "anchihoye",
    video: "ECIlQ1UgpAI",
    by: "Temesgen",
    lines: null,
  },
  {
    id: "temesgen-perf-dawid",
    title: "13 · Performance: Dawid BeBegena",
    geez: "ዳዊት በበገና · አቀራረብ",
    kind: "Video",
    preset: "anchihoye",
    video: "UY_35d3AYlc",
    by: "Temesgen",
    lines: null,
  },
  {
    id: "temesgen-perf-woe-me",
    title: "14 · Performance: Woe Me",
    geez: "ዋ! እኔን · አቀራረብ",
    kind: "Video",
    preset: "anchihoye",
    video: "zrL8SoYhdBs",
    by: "Temesgen",
    lines: null,
  },
  {
    id: "temesgen-conclusion",
    title: "15 · Conclusion",
    geez: "ማጠቃለያ",
    kind: "Video",
    preset: "anchihoye",
    video: "fZyyiEbQEMk",
    videoAm: "VBSRqDuBYbA",
    by: "Temesgen",
    lines: null,
  },
];

const storeKey = "begena.custom.v1";

function customRecords() {
  try {
    const items = JSON.parse(localStorage.getItem(storeKey) || "[]");
    if (Array.isArray(items)) return items;
  } catch {
    throw noteError("storage");
  }
  throw noteError("storage");
}

export function customLessons() {
  return customRecords().map(item => createScore({ mode: "finger", ...item }));
}

function writeRecords(records) {
  try {
    localStorage.setItem(storeKey, JSON.stringify(records));
  } catch {
    throw noteError("storage");
  }
}

export function saveLesson(score) {
  const { lines, kind, ...item } = createScore({ ...score, id: score.id ?? crypto.randomUUID() });
  const records = customRecords().filter(record => record.id !== item.id);
  writeRecords([...records, item]);
  return { ...item, lines, kind };
}

export function removeLesson(id) {
  writeRecords(customRecords().filter(item => item.id !== id));
}

export function stringFor(lesson: Lesson, note: number | "-"): number | null {
  if (note == null || note === "-") return null;
  return lesson.mode === "string" ? note : PLAY_STRINGS[note - 1];
}

export function newSession(lesson: Lesson) {
  const noteLines = lesson.lines?.map(line => line.flat().filter(note => note !== "-")) ?? [];
  let startedAt = 0;
  const stats = new Map();

  function entryFor(stringNumber) {
    let rec = stats.get(stringNumber);
    if (!rec) {
      rec = { hits: 0, misses: 0, confusedWith: new Map() };
      stats.set(stringNumber, rec);
    }
    return rec;
  }

  return {
    lesson,
    line: 0,
    index: 0,
    wrong: 0,
    round: 1,
    hits: 0,
    done: false,
    get target() {
      return this.done || !noteLines.length ? null : stringFor(lesson, noteLines?.[this.line]?.[this.index]);
    },
    get attempts() {
      return this.hits + this.wrong;
    },
    get accuracy() {
      return this.attempts > 0 ? Math.round((this.hits / this.attempts) * 100) : null;
    },
    pluck(string) {
      const expected = this.target;
      if (expected === null) return;
      if (!startedAt) startedAt = performance.now();
      const rec = entryFor(expected);
      if (string !== expected) {
        this.wrong++;
        rec.misses++;
        rec.confusedWith.set(string, (rec.confusedWith.get(string) ?? 0) + 1);
        return false;
      }
      this.hits++;
      rec.hits++;
      if (++this.index === noteLines[this.line].length) {
        this.index = 0;
        if (++this.line === noteLines.length) {
          this.line = 0;
          this.round++;
        }
      }
      return true;
    },
    seek(lineIndex, noteIndex) {
      if (!noteLines.length) return false;
      const line = Math.max(0, Math.min(noteLines.length - 1, Math.trunc(lineIndex)));
      const notes = noteLines[line] ?? [];
      if (!notes.length) return false;
      this.line = line;
      this.index = Math.max(0, Math.min(notes.length - 1, Math.trunc(noteIndex)));
      this.done = false;
      return true;
    },
    report() {
      const keys = [...stats.entries()]
        .map(([stringNumber, rec]) => {
          const attempts = rec.hits + rec.misses;
          let topMistakeString = null;
          let topMistakeCount = 0;
          for (const [wrongStr, count] of rec.confusedWith.entries()) {
            if (count > topMistakeCount) {
              topMistakeCount = count;
              topMistakeString = wrongStr;
            }
          }
          return {
            stringNumber,
            hits: rec.hits,
            misses: rec.misses,
            attempts,
            accuracy: attempts > 0 ? Math.round((rec.hits / attempts) * 100) : 100,
            topMistakeString,
          };
        })
        .sort((a, b) => a.accuracy - b.accuracy || b.misses - a.misses);
      return {
        hits: this.hits,
        wrong: this.wrong,
        attempts: this.attempts,
        accuracy: this.accuracy,
        rounds: this.round - 1,
        durationMs: startedAt ? Math.max(0, performance.now() - startedAt) : 0,
        keys,
        needsWork: keys.filter(k => k.misses > 0),
      };
    },
  };
}
