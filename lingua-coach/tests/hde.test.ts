import {readFile} from "node:fs/promises";
import {runInNewContext} from "node:vm";
import {afterEach,describe,expect,it,vi} from "vitest";
import {hdeGlyph,hdeWord,hdeMnemonicComponents} from "../lib/hde";
import {resolveStructure} from "../lib/hanzi-structure";
import {VoiceService} from "../lib/voice-service";
import {handleHdeRecords} from "../lib/hde-hosting";

const root="public/hde/1.0";

afterEach(()=>vi.unstubAllGlobals());

describe("HDE 1.0",()=>{
  it("uses the supplied API for geometry, dictionary data and mnemonic labels, with exact-word fallback",async()=>{
    const window={};
    runInNewContext(await readFile(root+"/bundle.js","utf8"),{window,structuredClone});
    vi.stubGlobal("window",window);
    const fetcher=vi.fn(async (url:string,options?:RequestInit)=>{
      if (url==="/api/voice") {
        expect(JSON.parse(String(options?.body))).toEqual({action:"hanzi-word-details",term:"休息",pinyin:"",meaning:""});
        return Response.json({pinyin:"xiūxi",meaning:"отдыхать"});
      }
      return Response.json(JSON.parse(await readFile(root+url.replace("/hde/1.0",""),"utf8")));
    });
    vi.stubGlobal("fetch",fetcher);
    const entry=await hdeWord("休");
    expect(entry?.pinyin).toBe("xiū");
    expect(entry?.translations.some(value=>value.includes("отдыхать"))).toBe(true);
    const glyph=await hdeGlyph("休");
    expect(glyph?.strokes).toHaveLength(6);
    expect(resolveStructure("休",undefined,glyph!).areas.flatMap(area=>area.strokes)).toEqual([0,1,2,3,4,5]);
    expect(await hdeMnemonicComponents("休")).toEqual(expect.arrayContaining([expect.objectContaining({char:"木"})]));
    const service=new VoiceService();
    const signal=new AbortController().signal;
    expect((await service.hanziWordDetails("休","","",signal)).pinyin).toBe("xiū");
    expect(fetcher.mock.calls.some(([url])=>url==="/api/voice")).toBe(false);
    expect(await service.hanziWordDetails("休息","","",signal)).toEqual({pinyin:"xiūxi",meaning:"отдыхать"});
  });

  it("passes the read token only to GitHub and rejects anonymous requests",async()=>{
    const fetcher=vi.fn(async()=>Response.json({character:"休"}));
    vi.stubGlobal("fetch",fetcher);
    const path="/hde/1.0/data/characters/4F11.json";
    const env={HDE_GITHUB_TOKEN:"fixture"};
    const url="https://example.test"+path;
    expect((await handleHdeRecords(new Request(url),path,env)).status).toBe(401);
    expect(fetcher).not.toHaveBeenCalled();
    const result=await handleHdeRecords(new Request(url,{headers:{"oai-authenticated-user-id":"fixture"}}),path,env);
    expect(await result.json()).toEqual({character:"休"});
    expect(fetcher).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/api\.github\.com\//),expect.objectContaining({
      headers:expect.objectContaining({Authorization:"Bearer fixture"}),redirect:"error",
    }));
  });
});
