import { PRESETS } from "./engine.ts";

export const MAX_SCORE_SIZE = 32000;
export const MAX_SCORE_TITLE = 80;

const messages = {
  empty: ["Enter at least one line of notation.", "ቢያንስ አንድ መስመር ኖታ ያስገቡ።"],
  size: ["Keep the score under 32,000 characters.", "ኖታው ከ32,000 ቁምፊዎች በታች ይሁን።"],
  finger: ["Use finger numbers 1–5 and a dash for each pause.", "የጣት ቁጥሮች 1–5 እና ለእረፍት ሰረዝ ይጠቀሙ።"],
  string: ["Use string numbers 1–10 and a dash for each pause. Separate notes with spaces or commas.", "የክር ቁጥሮች 1–10 እና ለእረፍት ሰረዝ ይጠቀሙ። ኖታዎቹን በክፍተት ወይም በነጠላ ሰረዝ ይለዩ።"],
  title: ["Give your score a title of 1–80 characters.", "ለኖታው ከ1–80 ቁምፊዎች ርዕስ ይስጡ።"],
  preset: ["Choose a supported qenet.", "ከተዘረዘሩት ቅኝቶች አንዱን ይምረጡ።"],
  tempo: ["Enter a tempo from 30 to 180 BPM.", "ከ30 እስከ 180 BPM ያስገቡ።"],
  json: ["Use valid JSON with a notes field, or a list of notes.", "የnotes መስክ ወይም የኖታ ዝርዝር ያለው JSON ይጠቀሙ።"],
  mode: ["Use ‘string’ or ‘finger’ as the notation type.", "ለኖታው ዓይነት ‘string’ ወይም ‘finger’ ይጠቀሙ።"],
  read: ["The notes file could not be read.", "የኖታ ፋይሉን ማንበብ አልተቻለም።"],
  storage: ["The saved notes library is unavailable.", "የተቀመጡት ኖታዎች አይገኙም።"],
};

export function noteError(code: keyof typeof messages, line?: number) {
  return Object.assign(new Error(messages[code][0]), { code, line });
}

export function errorText(error, language) {
  const translated = messages[error.code]?.[language === "am" ? 1 : 0] ?? error.message;
  if (!error.line) return translated;
  return `${language === "am" ? "መስመር" : "Line"} ${error.line} — ${translated}`;
}

export type Notation = (number | "-")[][][];

export function parseNotation(text: string, mode = "finger"): Notation {
  if (typeof text !== "string" || !text.trim()) throw noteError("empty");
  if (text.length > MAX_SCORE_SIZE) throw noteError("size");
  if (mode !== "finger" && mode !== "string") throw noteError("mode");
  const lines = [];
  for (const [index, raw] of text.split(/\r\n?|\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const sections = line.split("|").filter(group => group.trim());
    const tokens = sections.map(section => section.trim().split(/[\s,]+/).filter(Boolean));
    const groups = mode === "finger" ? tokens.flat().map(group => [...group]) : tokens;
    const valid = mode === "finger" ? /^[1-5]$/ : /^(?:[1-9]|10)$/;
    const notes = groups.flat();
    if (!notes.some(note => valid.test(note)) || notes.some(note => note !== "-" && !valid.test(note))) {
      throw noteError(mode, index + 1);
    }
    lines.push(groups.map(group => group.map(note => note === "-" ? note : Number(note))));
  }
  return lines;
}

function jsonNotes(notes) {
  if (typeof notes === "string") return notes;
  if (!Array.isArray(notes)) throw noteError("json");
  const token = value => {
    if (!["number", "string"].includes(typeof value) || !/^([0-9-]+)$/.test(String(value))) throw noteError("json");
    return value;
  };
  return notes.some(Array.isArray)
    ? notes.map(line => (Array.isArray(line) ? line : [line]).map(token).join(" ")).join("\n")
    : notes.map(token).join(" ");
}

export function readNotesFile(text, name = "") {
  if (typeof text !== "string") throw noteError("read");
  if (text.length > MAX_SCORE_SIZE) throw noteError("size");
  const fileTitle = name.replace(/\.[^.]*$/, "").slice(0, MAX_SCORE_TITLE);
  if (!/\.json$/i.test(name) && !/^\s*[\[{]/.test(text)) return { title: fileTitle, notes: text };
  let record;
  try { record = JSON.parse(text.replace(/^\uFEFF/, "")); }
  catch { throw noteError("json"); }
  if (!record || typeof record !== "object") throw noteError("json");
  if (Array.isArray(record)) record = { notes: record };
  const { notation, qenet, tempo } = record;
  const mode = notation ?? record.mode;
  const preset = qenet ?? record.preset;
  if (mode != null && mode !== "finger" && mode !== "string") throw noteError("mode");
  if (preset != null && !PRESETS.some(item => item.id === preset)) throw noteError("preset");
  if (tempo != null && (typeof tempo !== "number" || tempo < 30 || tempo > 180)) throw noteError("tempo");
  if (record.title != null && (typeof record.title !== "string" || !record.title.trim() || record.title.trim().length > MAX_SCORE_TITLE)) {
    throw noteError("title");
  }
  return { title: record.title ?? fileTitle, notes: jsonNotes(record.notes), mode, preset, tempo };
}

export function createScore({ id, title, notes, mode = "string", preset, tempo = 72 }: { id?: string; title: string; notes: string; mode?: string; preset?: string; tempo?: number }) {
  const lines = parseNotation(notes, mode);
  if (typeof title !== "string" || !title.trim() || title.trim().length > MAX_SCORE_TITLE) throw noteError("title");
  if (preset != null && !PRESETS.some(item => item.id === preset)) throw noteError("preset");
  if (!Number.isFinite(tempo) || tempo < 30 || tempo > 180) throw noteError("tempo");
  return { id, title: title.trim(), notes, mode, preset, tempo, lines, kind: "Your score" };
}
