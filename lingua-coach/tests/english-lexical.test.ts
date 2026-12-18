import {afterEach,describe,expect,it,vi} from "vitest";
import {lexicalKey,lexicalOf,storeLexical,toggleSynonym} from "../lib/english-lexical";
import {wordSchema,type Word} from "../lib/schema";
import {handleVoice} from "../lib/voice-server";

const lead:Word={id:"lead",term:"lead",language:"English",translation:"свинец",example:""};
const answer={ipa:"led",synonyms:["metal"," Metal ","lead"]};

afterEach(()=>vi.unstubAllGlobals());
describe("English dictionary lexical data",()=>{
  it("stores only valid suggestions, keeps selections separate and survives serialization",()=>{
    const word=storeLexical(lead,lexicalKey(lead,"en-GB"),answer,"en-GB");
    expect(word.englishLexical?.synonyms).toEqual(["metal"]);
    expect(word.savedSynonyms).toBeUndefined();
    const selected=toggleSynonym(word,"metal");
    const refreshed=storeLexical(selected,lexicalKey(selected,"en-GB"),{ipa:"led",synonyms:[]},"en-GB");
    const restored=wordSchema.parse(JSON.parse(JSON.stringify(refreshed)));
    expect(restored.savedSynonyms).toEqual(["metal"]);
    expect(lexicalOf(restored,"en-GB")?.ipa).toBe("led");
    expect(toggleSynonym(restored,"METAL").savedSynonyms).toEqual([]);
  });

  it("discards stale answers following a sense, dialect or term change",()=>{
    const key=lexicalKey(lead,"en-GB");
    const changedSense={...lead,translation:"вести"};
    const changedTerm={...lead,term:"leader"};
    expect(storeLexical(changedSense,key,answer,"en-GB")).toBe(changedSense);
    expect(storeLexical(changedTerm,key,answer,"en-GB")).toBe(changedTerm);
    expect(storeLexical(lead,key,answer,"en-US")).toBe(lead);
  });

  it("sends the sense and dialect to the existing provider route and accepts IPA theta",async()=>{
    const expected={ipa:"θɪŋk",synonyms:["consider"]};
    const payload={term:"think",meaning:"обдумывать",dialect:"en-GB"};
    vi.stubGlobal("fetch",vi.fn(async (_url:string,options?:RequestInit)=>{
      const body=JSON.parse(String(options?.body));
      expect(JSON.parse(body.messages[1].content)).toEqual(payload);
      return Response.json({choices:[{message:{role:"assistant",content:JSON.stringify(expected)},finish_reason:"stop"}]});
    }));
    const response=await handleVoice(new Request("http://localhost/api/voice",{method:"POST",
      body:JSON.stringify({action:"dictionary-lexical",...payload})}),"test");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expected);
  });
});
