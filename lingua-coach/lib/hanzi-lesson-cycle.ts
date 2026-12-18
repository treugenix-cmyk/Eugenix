import type {HanziLesson} from "./hanzi";

export type GlyphPhase="guided"|"memory"|"demo"|"complete";

export function lessonWritingPhase(stage:HanziLesson["stage"]):"guided"|"memory" {
  return stage==="memory" ? "memory" : "guided";
}

// A demonstration restores the guide, or returns to memory after a manual replay.
export function afterDemonstration(replayFromMemory:boolean):GlyphPhase {
  return replayFromMemory ? "memory" : "guided";
}
export function lessonColors(enabled:boolean,phase:GlyphPhase,replayFromMemory=false) {
  return enabled && phase!=="memory" && phase!=="complete" && !replayFromMemory;
}
export function nextGlyph(glyph:number,length:number) {
  return glyph+1<length ? glyph+1 : undefined;
}
