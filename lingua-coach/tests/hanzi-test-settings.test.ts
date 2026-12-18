import {describe,expect,it} from "vitest";
import {availableHints,mistakeStep,recordTestResult,restoreTestSettings,setHintSlot,toggleTestAnswer,type TestItem} from "../lib/hanzi-test";
import {emptyNotebook,restoreNotebook} from "../lib/hanzi-mnemonics";

const word:TestItem={id:"hanzi:计算机",text:"计算机",meaning:"компьютер",pinyin:"jìsuànjī",association:"计算机 — считает"};
describe("test hints and answer state",()=>{
  it("replaces slots in place, clears duplicate assignments, and allows several disabled slots",()=>{
    expect(setHintSlot(["association","pinyin","color"],0,"color")).toEqual(["color","pinyin","none"]);
    expect(setHintSlot(["color","pinyin","none"],1,"none")).toEqual(["color","none","none"]);
  });

  it("skips absent entries while preserving order and allowing partial color data",()=>{
    const item={...word,pinyin:"",association:undefined};
    expect(availableHints(["association","none","color"],item,true)).toEqual(["color"]);
    expect(availableHints(["association","pinyin","color"],item,false)).toEqual([]);
    expect(availableHints(["none","color","association"],word,true)).toEqual(["color","association"]);
  });

  it("counts separate answer openings and classifies results independently of error count",()=>{
    const open=toggleTestAnswer({open:false,views:0});
    expect(open).toEqual({open:true,views:1});
    const closed=toggleTestAnswer(open);
    expect(closed).toEqual({open:false,views:1});
    const reopened=toggleTestAnswer(closed);
    expect(reopened).toEqual({open:true,views:2});
    expect(recordTestResult(word.id,"passed",4,1,[],0)).toMatchObject({category:"independent",independent:true,errors:4,resets:1});
    expect(recordTestResult(word.id,"passed",0,0,[],reopened.views)).toMatchObject({category:"assisted",hintCount:0,answerViews:2,revealed:true});
    expect(recordTestResult(word.id,"passed",0,0,["color","pinyin"],0)).toMatchObject({category:"assisted",hintCount:2,hints:["color","pinyin"]});
    expect(recordTestResult(word.id,"skipped",0,0,[],1)).toMatchObject({category:"skipped",independent:false});
  });

  it("records activation separately from views and counts repeats per glyph position",()=>{
    expect(availableHints(["strokeOrder"],word,false)).toEqual([]);
    expect(availableHints(["strokeOrder"],word,false,true)).toEqual(["strokeOrder"]);
    const unused=recordTestResult(word.id,"passed",1,0,["strokeOrder"],0);
    expect(unused).toMatchObject({activationOrder:["strokeOrder"],strokeOrderViewCount:0,hints:[],hintCount:0,independent:true});
    const viewed=recordTestResult(word.id,"passed",2,1,["strokeOrder","color"],0,[
      {glyph:"计",index:0,views:2},{glyph:"机",index:2,views:1},
    ]);
    expect(viewed).toMatchObject({strokeOrderViewCount:3,hintCount:2,category:"assisted",strokeOrderViews:[
      {glyph:"计",index:0,views:2},{glyph:"机",index:2,views:1},
    ]});
    expect(setHintSlot(["association","pinyin","color","strokeOrder"],0,"strokeOrder")).toEqual(["strokeOrder","pinyin","color","none"]);
    expect(restoreTestSettings({order:["none","none","none","none"],errorLimit:4}).order).toEqual(["none","none","none","none"]);
  });

  it("keeps zero and never distinct and preserves both independent color settings",()=>{
    expect(mistakeStep(0,0)).toEqual({reset:true,count:0});
    expect(mistakeStep(0,1)).toEqual({reset:true,count:0});
    expect(mistakeStep(3,4)).toEqual({reset:true,count:0});
    expect(mistakeStep(100,"never")).toEqual({reset:false,count:101});
    for (const colorScope of ["all","current"] as const) for (const colorContent of ["both","meaning"] as const) {
      const input={order:["color"],errorLimit:0,colorScope,colorContent};
      expect(restoreTestSettings(input)).toEqual({...input,order:["color","none","none","strokeOrder"]});
    }
    expect(restoreTestSettings({order:["color"],errorLimit:"never"}).errorLimit).toBe("never");
  });

  it("migrates old settings without rewriting stored results or compacting the new disabled slots",()=>{
    expect(restoreTestSettings({order:["color","reveal","association","pinyin"],errorLimit:2})).toEqual({order:["color","association","pinyin","strokeOrder"],errorLimit:2});
    expect(restoreTestSettings({order:["none","pinyin","none"],errorLimit:4}).order).toEqual(["none","pinyin","none","strokeOrder"]);
    const legacy={...emptyNotebook,testSettings:{order:["reveal","color","pinyin","association"],errorLimit:1},testResults:[{
      ...recordTestResult(word.id,"passed",0,0,[],0),hints:["reveal" as const],
    }]};
    const migrated=restoreNotebook(legacy as unknown as Parameters<typeof restoreNotebook>[0]);
    expect(migrated.testSettings?.order).toEqual(["color","pinyin","association","strokeOrder"]);
    expect(migrated.testResults).toBe(legacy.testResults);
    expect(restoreNotebook(migrated)).toBe(migrated);
    const malformed={...legacy,testSettings:{errorLimit:4}} as Parameters<typeof restoreNotebook>[0];
    expect(restoreNotebook(malformed).testResults).toBe(legacy.testResults);
  });
});
