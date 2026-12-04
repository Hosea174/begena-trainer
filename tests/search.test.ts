import { expect, test } from "bun:test";
import { latinAlias, normalizeSearch, searchRank } from "../src/search.ts";
import { lessons } from "../src/lessons.ts";
import songs from "../src/data/nigat-songs.json";

test("search handles both scripts, word order, spacing, typos and homophones", () => {
  const fields = ["Abatachin", "አባታችን", "Alemu Aga", "Selamta"];
  for (const query of ["abatachn", "abatacin", "አባታች", "አባችን", "aga abatachin", "aba tachin"]) {
    expect(Number.isFinite(searchRank(query, fields))).toBe(true);
  }
  expect(normalizeSearch("ሠላም ዓለም")).toBe(normalizeSearch("ሰላም አለም"));
  expect(searchRank("zzzzzzzz", fields)).toBe(Infinity);
  expect(searchRank("", fields)).toBe(0);
  expect(searchRank("Abatachin", fields)).toBeLessThan(searchRank("abatachni", fields));
  expect(latinAlias("አባታችን")).toBe("abatachn");
});

test("all 120 source songs have playable begena notes, provenance and searchable titles", () => {
  expect(songs).toHaveLength(120);
  expect(new Set(songs.map(song => song.id)).size).toBe(120);
  for (const song of songs) {
    const lesson = lessons.find(item => item.id === song.id);
    expect(lesson.lines.flat(2).length).toBeGreaterThan(0);
    expect(lesson.lines.flat(2).every(note => typeof note === "number" && note >= 1 && note <= 5)).toBe(true);
    expect(song.sourcePage).toBeGreaterThanOrEqual(12);
    expect(song.sourceNotation.length).toBeGreaterThan(0);
    expect(searchRank(song.geez, [lesson.title, lesson.geez])).toBe(0);
    expect(searchRank(lesson.title, [lesson.title, lesson.geez])).toBe(0);
  }
  expect(songs[0].notes).toBe("4245 313 15423 312 45\n4245 313 15442 222");
  expect(songs[2].notes.split("\n")).toHaveLength(4);
});
