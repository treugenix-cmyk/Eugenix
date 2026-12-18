import {editExampleTranslation,toggleOption} from "../lib/dictionary-options";
import {describe,expect,it} from "vitest";
import {exampleFor,writeExample} from "../lib/hanzi-examples";
import {emptyNotebook,type HanziNotebook} from "../lib/hanzi-mnemonics";

const legacy:HanziNotebook={...emptyNotebook,cards:[{
  id:"old-card",char:"休",pinyin:"xiū",meaning:"отдыхать",language:"Русский",parts:["亻","木"],
  savedAt:"2026-01-01",associations:[],examples:["我们休息一下。","他需要休息。"],
}]};
describe("Shared Hanzi examples",()=>{
  it("reads an older import and keeps its original texts when confirming a replacement",()=>{
    const original=exampleFor(legacy,"休")!;
    expect(original).toMatchObject({text:"我们休息一下。",translation:""});
    const proposed={id:"new",text:"下午休息吧。",translation:"Давай отдохнём после обеда."};
    const cached=writeExample(legacy,"休",proposed);
    expect(exampleFor(cached,"休")).toEqual(original);
    const confirmed=writeExample(cached,"休",proposed,{activate:true});
    expect(exampleFor(confirmed,"休")).toMatchObject(proposed);
    expect(confirmed.cards).toEqual(legacy.cards);
  });
  it("protects user edits and keeps translations separate across sentences and words",()=>{
    const original=exampleFor(legacy,"休")!;
    const edited=writeExample(legacy,"休",{...original,translation:"Давайте передохнём."},{user:true});
    const automatic=writeExample(edited,"休",{...original,id:"api",translation:"Мы отдохнём."});
    expect(exampleFor(automatic,"休")).toMatchObject({id:original.id,translation:"Давайте передохнём.",edited:true});
    expect(exampleFor(automatic,"休","他需要休息。")?.translation).toBe("");
    expect(exampleFor(automatic,"休息",original.text)?.translation).toBe("");
  });
  it("keeps the source when its translation is deleted and rejects automatic restoration",()=>{
    const example=exampleFor(legacy,"休")!;
    const removed=editExampleTranslation({...example,translation:"Передохнём."}," ");
    const written=writeExample(legacy,"休",removed,{user:true});
    const reloaded=JSON.parse(JSON.stringify(written));
    const automatic=writeExample(reloaded,"休",{...example,translation:"Автоматический перевод"});
    expect(exampleFor(automatic,"休")).toMatchObject({id:example.id,text:example.text,translation:"",translationRemoved:true});
    expect(toggleOption(["Rest."]," rest! ")).toEqual([]);
    expect(toggleOption(["Rest."],"Take a pause")).toEqual(["Rest.","Take a pause"]);
  });
});
