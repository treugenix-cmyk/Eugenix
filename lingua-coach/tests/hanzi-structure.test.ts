import {describe,expect,it} from "vitest";
import {components,resolveStructure,type Structure} from "../lib/hanzi-structure";
import type {StrokeData} from "../lib/hanzi";
import structure from "../public/hanzi/structure.json";
import rest from "../public/hanzi/休.json";
import tree from "../public/hanzi/木.json";
import mouth from "../public/hanzi/口.json";
import forest from "../public/hanzi/森.json";
import electric from "../public/hanzi/电.json";

const strokes=(data:{strokes:string[];medians:number[][][];radStrokes?:number[]}):StrokeData=>({...data,medians:data.medians.map(stroke=>stroke.map(([x,y])=>[x,y]))});

describe("Hanzi structural data",()=>{
  it("builds one measured area for confirmed atomic glyphs and rejects missing structure for other glyphs",()=>{
    for (const [glyph,outline,record] of [["木",tree,structure.木],["口",mouth,structure.口]] as const) {
      const result=resolveStructure(glyph,record as Structure,strokes(outline));
      expect(result.status).toBe("complete");
      expect(result.areas).toHaveLength(1);
      expect(result.areas[0]).toMatchObject({id:"root",symbol:glyph,strokes:outline.strokes.map((_,index)=>index)});
      expect(result.areas[0].width).toBeGreaterThan(0);
      expect(result.areas[0].width).toBeLessThan(1);
    }
    expect(resolveStructure("休",undefined,strokes(rest)).status).toBe("unavailable");
  });

  it("keeps partial contours, restores a verified radical, and rejects incompatible stroke data",()=>{
    const [ids,matches,hash,radical]=structure.休 as Structure;
    const partial:Structure=[ids,matches.map((match,index)=>index===0 || index===4 ? null : match),hash,radical];
    const value=resolveStructure("休",partial,strokes(rest));
    expect(value.status).toBe("partial");
    expect(value.areas.map(area=>area.strokes)).toEqual([[0,1],[2,3,5]]);
    expect(resolveStructure("休",partial,{...strokes(rest),radStrokes:[0,2]}).areas.map(area=>area.strokes)).toEqual([[1],[2,3,5]]);
    expect(resolveStructure("休",partial,strokes(tree)).status).toBe("unavailable");
  });

  it("keeps exact repeated paths and stable distinct colors for full and partial data",()=>{
    const [ids,matches,hash]=structure.森 as Structure;
    const full=resolveStructure("森",[ids,matches,hash],strokes(forest));
    const partial=resolveStructure("森",[ids,matches.map((match,index)=>index<4 ? null : match),hash],strokes(forest));
    expect(full.status).toBe("complete");
    expect(full.parts.map(part=>part.id)).toEqual(["0","1.0","1.1"]);
    expect(new Set(full.parts.map(part=>part.color)).size).toBe(3);
    expect(partial.areas.map(part=>part.color)).toEqual(full.areas.slice(1).map(part=>part.color));
    expect(resolveStructure("林",[ids,matches,hash],strokes(forest)).parts[0].color).not.toBe(full.parts[0].color);
  });

  it("preserves overlapping bounds from measured contours",()=>{
    const result=resolveStructure("电",structure.电 as Structure,strokes(electric));
    expect(result.status).toBe("complete");
    const [first,second]=result.areas;
    expect(first.x).toBeLessThan(second.x+second.width);
    expect(second.x).toBeLessThan(first.x+first.width);
    expect(first.y).toBeLessThan(second.y+second.height);
    expect(second.y).toBeLessThan(first.y+first.height);
  });

  it("retains known branches of an incomplete nested IDS and omits unknown meanings",()=>{
    expect(components("⿴囗⿻木⿰𰻞？")).toEqual([
      {id:"0",symbol:"囗",meaning:"ограда"},
      {id:"1.0",symbol:"木",meaning:"дерево"},
      {id:"1.1.0",symbol:"𰻞",meaning:""},
    ]);
    expect(components("⿲矢艹礻").map(part=>part.meaning)).toEqual(["стрела","трава, растение","дух"]);
  });
});
