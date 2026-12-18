import {describe,expect,it} from "vitest";
import {ALL,UNSET,changeSelection,deleteSet,emptyCardSets,membership,pruneSets,saveSet,selectCards,selection,updateMembership} from "../lib/card-sets";
import {mergeHanziImport,previewHanziImport,readHanziFile} from "../lib/hanzi-import";
import {readTextImport} from "../lib/vocabulary-import";
import {exampleFor} from "../lib/hanzi-examples";
import {emptyNotebook} from "../lib/hanzi-mnemonics";
import {dialogueVocabulary,initialStore} from "../lib/session";

describe("card sets",()=>{
  const first=saveSet(emptyCardSets,"  HSK 1  ","zh")!;
  const second=saveSet(first,"Работа","zh")!;
  const data=saveSet(second,"Работа","en")!;
  const [a,b,c]=data.sets;
  const cards=[{id:"1"},{id:"2"},{id:"3"},{id:"4"}];
  it("unions sets by ID, permits unassigned cards, and never crosses languages",()=>{
    const one=updateMembership(data,["1","2"],"zh",[a.id]);
    const two=updateMembership(one,["2","3"],"zh",[b.id,c.id],true);
    expect(two.links).toHaveLength(4);
    expect(selectCards(cards,two,"zh",[a.id,b.id])).toEqual(cards.slice(0,3));
    expect(selectCards(cards,two,"zh",[a.id,UNSET])).toEqual([cards[0],cards[1],cards[3]]);
    expect(selectCards(cards,two,"zh",[])).toEqual([]);
    expect(selectCards(cards,two,"zh",[ALL])).toEqual(cards);
    expect(updateMembership(two,["2"],"zh",[b.id],true).links).toEqual(two.links);
    expect(changeSelection([ALL],a.id)).toEqual([a.id]);
    expect(changeSelection([a.id],ALL)).toEqual([ALL]);
  });
  it("renames without breaking selection and removes only dangling links",()=>{
    const linked=updateMembership(data,["1"],"zh",[a.id,b.id]);
    const stored={...linked,filters:{"zh:lesson":[a.id],"zh:test":[b.id]}};
    const renamed=saveSet(stored,"Первый","zh",a.id)!;
    expect(renamed.links).toEqual(linked.links);
    expect(selection(renamed,"zh","lesson")).toEqual([a.id]);
    const deleted=deleteSet(renamed,a.id);
    expect(selection(deleted,"zh","lesson")).toEqual([]);
    expect(membership(deleted,"1","zh")).toEqual([b.id]);
    expect(pruneSets(deleted,[],[]).links).toEqual([]);
    expect(saveSet(data," hsk 1 ","zh")).toBeUndefined();
    expect(saveSet(data," ","zh")).toBeUndefined();
    expect(saveSet(data,"Все слова","zh")).toBeUndefined();
    expect(selection(emptyCardSets,"zh","lesson")).toEqual([ALL]);
  });
  it("limits mandatory English vocabulary to the selected cards",()=>{
    const store=initialStore();
    const word=store.vocabulary.find(word=>word.language==="English")!;
    const linked=updateMembership(data,[word.id],"en",[c.id]);
    expect(dialogueVocabulary({...store,cardSets:{...linked,filters:{"en:dialogue":[c.id]}}},"English")).toEqual([word]);
    expect(dialogueVocabulary({...store,cardSets:{...linked,filters:{"en:dialogue":[]}}},"English")).toEqual(store.vocabulary);
    expect(dialogueVocabulary(store,"English")).toContain(word);
  });
});

describe("Chinese example import",()=>{
  it("retains legacy examples and stores six-column translations without replacing saved values",()=>{
    const rows=previewHanziImport(readTextImport('休;xiū;отдыхать;Ассоциация;我想休息一下。;"Я хочу отдохнуть; немного."\n明;míng;светлый;;房间很明亮。',"csv"),emptyNotebook);
    expect(rows.map(row=>row.status)).toEqual(["new","new"]);
    const notebook=mergeHanziImport(emptyNotebook,rows,false);
    expect(exampleFor(notebook,"休")?.translation).toBe("Я хочу отдохнуть; немного.");
    expect(exampleFor(notebook,"明")?.translation).toBe("");
    const copy=JSON.parse(JSON.stringify(notebook));
    const duplicate=previewHanziImport(readTextImport("休;xiū;отдыхать;;我想休息一下。;Другой перевод","csv"),copy);
    expect(exampleFor(mergeHanziImport(copy,duplicate,true),"休")?.translation).toBe("Я хочу отдохнуть; немного.");
    expect(exampleFor(copy,"明")?.text).toBe("房间很明亮。");
  });
  it("reads a sixth XLSX column and a quoted comma in CSV",async()=>{
    const {utils,write}=await import("@e965/xlsx");
    const wb=utils.book_new();
    utils.book_append_sheet(wb,utils.aoa_to_sheet([["好","hǎo","хорошо","","很好。","Очень хорошо."]]),"中文");
    const file=new File([write(wb,{bookType:"xlsx",type:"array"})],"words.xlsx");
    expect(previewHanziImport(await readHanziFile(file),emptyNotebook)[0].exampleTranslation).toBe("Очень хорошо.");
    const csv=new File(['好,hǎo,"хороший, хорошо",,很好。,Очень хорошо.'],"words.csv");
    expect(previewHanziImport(await readHanziFile(csv),emptyNotebook)[0]).toMatchObject({meaning:"хороший, хорошо",exampleTranslation:"Очень хорошо."});
  });
});
