// The ready-made examples of the library: filtering, their words in the person's language, and
// putting one into the project. The list loads only when the library opens.
import { getLang, t, type MessageKey } from "../i18n";
import { copyPath } from "../workspace/share";
import type { Workspace } from "../workspace/workspace";

/** The words on one example: how it works, how to read it and what to watch for. */
export interface SampleNotes {
  how: string;
  read: string;
  limits: string;
}

export interface Sample {
  slug: string;
  kind: "indicator" | "strategy" | "expert";
  topic: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  name: string;
  summary: string;
  /** Name and summary in Vietnamese. */
  vi: [string, string];
  notes: { en: SampleNotes; vi: SampleNotes };
  source: string;
}

export interface SampleQuery {
  q: string;
  kind: string;
  level: string;
}

export const LEVELS = ["Beginner", "Intermediate", "Advanced"] as const;

export async function loadSamples(): Promise<Sample[]> {
  const { default: file } = await import("./generated/samples.json");
  return file.samples as unknown as Sample[];
}

export const sampleText = (s: Sample, lang: string = getLang()): { name: string; text: string } =>
  lang === "vi" ? { name: s.vi[0], text: s.vi[1] } : { name: s.name, text: s.summary };

export const sampleNotes = (s: Sample, lang: string = getLang()): SampleNotes =>
  lang === "vi" ? s.notes.vi : s.notes.en;

/** The inputs of a program with their default values, as its code states them. */
export function sampleInputs(source: string): { title: string; value: string }[] {
  return [...source.matchAll(/^input (\w+) = (.+?)(?: \((.*)\))?$/gm)].map((m) => ({
    title: /title = "([^"]*)"/.exec(m[3] ?? "")?.[1] ?? m[1]!,
    value: m[2]!.replace(/^"(.*)"$/, "$1"),
  }));
}

export const levelName = (level: Sample["level"]) =>
  t(`library.level.${level.toLowerCase()}` as MessageKey);

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

/** Every word of `q` in the name, summary, topic or file name (accents do not matter); easy ones first. */
export function findSamples(all: readonly Sample[], query: SampleQuery): Sample[] {
  const words = plain(query.q).split(/\s+/).filter(Boolean);
  return all
    .filter((s) => {
      if (query.kind && s.kind !== query.kind) return false;
      if (query.level && s.level !== query.level) return false;
      const text = plain([s.name, s.summary, ...s.vi, s.topic, s.slug].join(" "));
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
}

/** The sample's file in the project: the one already there when it is unchanged, else a new one. */
export async function addSample(ws: Workspace, s: Sample, open: boolean): Promise<string> {
  const path = `src/${s.slug}.glot`;
  if (ws.files.get(path) === s.source) {
    if (open) ws.open(path);
    return path;
  }
  return ws.create(copyPath(path, new Set(ws.files.keys())), s.source, open);
}
