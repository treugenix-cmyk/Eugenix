import {describe,expect,it} from "vitest";
import {mistakeStep,testItems} from "../lib/hanzi-test";
import {emptyNotebook} from "../lib/hanzi-mnemonics";
import {mergeHanziImport,previewHanziImport,readHanziFile} from "../lib/hanzi-import";
import {readTextImport} from "../lib/vocabulary-import";
import {type Point} from "../lib/hanzi";
import forest from "../public/hanzi/森.json";
import {resolveStructure,components,componentCount,type Structure} from "../lib/hanzi-structure";
import structure from "../public/hanzi/structure.json";
import quality from "../public/hanzi/品.json";
import person from "../public/hanzi/人.json";

describe("Hanzi practice and import",()=>{
  it.each([1,2,3,4])("resets only on mistake %i",limit=>{
    let count=0;
    for (let i=1;i<=limit;i++) {
      const result=mistakeStep(count,limit);
      expect(result.reset).toBe(i===limit);
      count=result.count;
    }
    expect(count).toBe(0);
  });
  it("bounds components by their stroke coordinates without inventing atomic components",()=>{
    const data=(entry:typeof person)=>({...entry,medians:entry.medians.map(path=>path.map(([x,y]):Point=>[x,y]))});
    const [top,left,right]=resolveStructure("森",structure.森 as Structure,data(forest)).areas;
    expect(top.y).toBeLessThan(left.y);
    expect(left.x).toBeLessThan(right.x);
    expect(new Set([top.color,left.color,right.color]).size).toBe(3);
    expect(resolveStructure("人",structure.人 as Structure,data(person))).toMatchObject({status:"complete",areas:[{symbol:"人",strokes:[0,1]}]});
    expect(componentCount("人",structure.人 as Structure)).toBe(1);
    expect(components(structure.明[0] as string)).toHaveLength(2);
    const mouths=resolveStructure("品",structure.品 as Structure,data(quality)).areas;
    expect(mouths.map(part=>[part.id,part.symbol,part.strokes])).toEqual([
      ["0","口",[0,1,2]],["1.0","口",[3,4,5]],["1.1","口",[6,7,8]],
    ]);
    expect(resolveStructure("品",structure.品 as Structure,data(forest)).status).toBe("unavailable");
    expect([... "计算机"].map(glyph=>components(structure[glyph as "计"][0] as string).length)).toEqual([2,2,2]);
    expect(components("⿴囗⿲木木木").map(part=>part.id)).toEqual(["0","1.0","1.1","1.2"]);
  });
  it("merges unique data, keeps edits, and keeps cards independent of technical availability",()=>{
    const source=readTextImport("计算机; jìsuànjī; компьютер, машина; Помогает считать; 我学习使用计算机。\n龍; lóng; дракон;;\nне слово; x; ошибка","csv");
    const original={...emptyNotebook,translations:{"计算机":"мой компьютер"}};
    const preview=previewHanziImport(source,original);
    expect(preview.map(row=>row.status)).toEqual(["new","new","error"]);
    const imported=mergeHanziImport(original,preview,false);
    expect(imported.cards).toHaveLength(2);
    const duplicate=previewHanziImport(source,imported);
    expect(duplicate[0].status).toBe("duplicate");
    expect(mergeHanziImport(imported,duplicate,false)).toEqual(imported);
    const merged=mergeHanziImport(imported,duplicate,true);
    expect(merged.cards[0].associations).toHaveLength(1);
    expect(merged.translations?.["计算机"]).toBe("мой компьютер, компьютер, машина");
    expect(testItems([])).toEqual([]);
    const items=testItems(imported.cards,imported.translations);
    expect(items.find(item=>item.text==="计算机")).toMatchObject({meaning:"мой компьютер",pinyin:"jìsuànjī",association:"Помогает считать"});
    expect(items.map(item=>item.id)).toEqual(imported.cards.map(card=>card.id));
    expect(testItems(imported.cards.filter(card=>card.char!=="龍")).map(item=>item.text)).toEqual(["计算机"]);
  });
  it("changes a duplicate association only on confirmed import with a nonempty value",()=>{
    const rows=(text:string,notebook:typeof emptyNotebook)=>previewHanziImport(readTextImport(`休;xiū;отдыхать;${text};我休息。;Я отдыхаю.`,"csv"),notebook);
    const saved=mergeHanziImport(emptyNotebook,rows("Первая",emptyNotebook),false);
    const replacement=rows("Вторая",saved);
    expect(replacement[0].updatesAssociation).toBe(true);
    expect(mergeHanziImport(saved,replacement,false).cards).toEqual(saved.cards);
    const changed=mergeHanziImport(saved,replacement,true);
    expect(changed.cards.map(card=>card.id)).toEqual(saved.cards.map(card=>card.id));
    expect(changed.cards[0].associations.map(item=>item.text)).toEqual(["Вторая","Первая"]);
    expect(mergeHanziImport(changed,rows("",changed),true).cards[0].associations).toEqual(changed.cards[0].associations);
    expect(testItems(changed.cards)[0].association).toBe("Вторая");
    expect(testItems(changed.cards,{},"all")[0].association).toBe("Вторая\n\nПервая");
  });
  it("reads all five XLSX fields and preserves Unicode",async()=>{
    const {utils,write}=await import("@e965/xlsx");
    const workbook=utils.book_new();
    utils.book_append_sheet(workbook,utils.aoa_to_sheet([["电脑","diànnǎo","компьютер","Электрический мозг","我用电脑工作。"]]),"Китайский");
    const file=new File([write(workbook,{bookType:"xlsx",type:"array"})],"words.xlsx");
    expect(previewHanziImport(await readHanziFile(file),emptyNotebook)[0]).toMatchObject({
      char:"电脑",pinyin:"diànnǎo",meaning:"компьютер",association:"Электрический мозг",example:"我用电脑工作。",
    });
  });
});
