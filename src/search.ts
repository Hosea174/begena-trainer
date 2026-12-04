// Practical Latin aliases for Ethiopic syllables; displayed titles stay unchanged.
const series = ["h", "l", "h", "m", "s", "r", "s", "sh", "q", "qw", "qh", "qhw", "b", "v", "t", "ch", "h", "hw", "n", "ny", "a", "k", "kw", "kh", "khw", "w", "a", "z", "zh", "y", "d", "dd", "j", "g", "gw", "gg", "t", "ch", "p", "ts", "ts", "f", "p"];
const vowels = ["e", "u", "i", "a", "e", "", "o", "wa"];

export function latinAlias(text: string): string {
  return [...text].map(char => {
    const offset = char.codePointAt(0) - 0x1200;
    if (offset < 0 || offset >= series.length * 8) return char;
    const consonant = series[Math.floor(offset / 8)];
    return consonant === "a" ? ["a", "u", "i", "a", "e", "e", "o", "wa"][offset % 8] : consonant + vowels[offset % 8];
  }).join("");
}

export function normalizeSearch(text: string): string {
  return text.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
    .replace(/[ሐ-ሗኀ-ኇ]/g, c => String.fromCodePoint(0x1200 + (c.codePointAt(0) % 8)))
    .replace(/[ሠ-ሧ]/g, c => String.fromCodePoint(0x1230 + (c.codePointAt(0) % 8)))
    .replace(/[ዐ-዗]/g, c => String.fromCodePoint(0x12a0 + (c.codePointAt(0) % 8)))
    .replace(/ኣ/g, "አ")
    .replace(/[ፀ-ፇ]/g, c => String.fromCodePoint(0x1338 + (c.codePointAt(0) % 8)))
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function distance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  rows[0] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

export function searchRank(query: string, fields: string[]): number {
  const needle = normalizeSearch(query).slice(0, 120);
  if (!needle) return 0;
  const haystack = fields.filter(Boolean).flatMap(field => [normalizeSearch(field), normalizeSearch(latinAlias(field))]);
  if (haystack.some(field => field === needle)) return 0;
  if (haystack.some(field => field.includes(needle))) return 1;
  if (haystack.some(field => field.replace(/ /g, "").includes(needle.replace(/ /g, "")))) return 2;
  const words = haystack.join(" ").split(/\s+/);
  let rank = 3;
  for (const token of needle.split(" ")) {
    if (words.some(word => word.startsWith(token))) continue;
    const allowance = token.length < 3 ? 0 : token.length < 7 ? 1 : 2;
    const best = Math.min(...words.filter(word => Math.abs(word.length - token.length) <= allowance).map(word => distance(token, word)));
    if (best > allowance) return Infinity;
    rank += best;
  }
  return rank;
}
