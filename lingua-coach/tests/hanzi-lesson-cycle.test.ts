import {describe,expect,it} from "vitest";
import {afterDemonstration,lessonColors,lessonWritingPhase,nextGlyph} from "../lib/hanzi-lesson-cycle";

describe("guided Hanzi lessons",()=>{
  it("steps once through each glyph in order and signals the end of the word",()=>{
    expect(nextGlyph(0,1)).toBeUndefined();
    expect([0,1,2,3].map(glyph=>nextGlyph(glyph,4))).toEqual([1,2,3,undefined]);
  });
  it("starts legacy study checkpoints directly on the writable template and preserves memory checkpoints",()=>{
    expect(lessonWritingPhase("study")).toBe("guided");
    expect(lessonWritingPhase("guided")).toBe("guided");
    expect(lessonWritingPhase("memory")).toBe("memory");
  });
  it("shows the guide after demonstration and keeps memory replays in the memory stage",()=>{
    expect(afterDemonstration(false)).toBe("guided");
    expect(afterDemonstration(true)).toBe("memory");
  });
  it("shares the color gate across guided writing and demonstration and blocks it in memory",()=>{
    for (const phase of ["demo","guided"] as const) {
      expect(lessonColors(true,phase)).toBe(true);
      expect(lessonColors(false,phase)).toBe(false);
    }
    expect(lessonColors(true,"demo",true)).toBe(false);
    expect(lessonColors(true,"memory")).toBe(false);
    expect(lessonColors(true,"complete")).toBe(false);
  });
});
