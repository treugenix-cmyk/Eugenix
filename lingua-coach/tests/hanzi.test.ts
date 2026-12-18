import { describe, expect, it } from "vitest";
import { characters, checkStroke, curriculum, gloss, hanziCategories, nextCharacter, type HanziProgress, type Point } from "../lib/hanzi";
import { activeAssociations, emptyNotebook, removeAssociation, replaceAssociationOptions, restoreNotebook, saveAssociation, updateCardAssociation } from "../lib/hanzi-mnemonics";
import person from "../public/hanzi/人.json";
import forest from "../public/hanzi/森.json";

describe("Hanzi handwriting",()=>{
  const points=(data:number[][][])=>data.map(path=>path.map(([x,y]):Point=>[x,y]));
  const medians=points(person.medians);
  const forestMedians=points(forest.medians);
  it("accepts reference trajectories with modest hand variation",()=>{
    expect(checkStroke(medians[0].map(([x,y])=>[x+35,y-22]),medians,0)).toBeUndefined();
    for (const [index,path] of forestMedians.entries()) {
      expect(checkStroke(path,forestMedians,index)).toBeUndefined();
    }
  });
  it("distinguishes reversed direction, wrong order, position and extra strokes",()=>{
    expect(checkStroke([...medians[0]].reverse(),medians,0)).toBe("direction");
    expect(checkStroke(medians[1],medians,0)).toBe("order");
    expect(checkStroke(medians[0].map(([x,y])=>[x+400,y]),medians,0)).toBe("shape");
    expect(checkStroke(medians[0],medians,2)).toBe("count");
  });
  it("introduces basics first and prioritizes struggling characters in review",()=>{
    expect(nextCharacter({},"人")).toBe("木");
    const progress:HanziProgress=Object.fromEntries(curriculum.map(char=>[char,{attempts:3,successes:3,errors:{},last:new Date().toISOString(),status:"mastered"}]));
    progress.森={...progress.森,successes:0,status:"learning",errors:{order:3}};
    expect(nextCharacter(progress,"人")).toBe("森");
    expect(gloss("人","Deutsch")).toBe("Mensch");
  });
});

describe("Hanzi notebook",()=>{
  it("uses graphical components and preserves legacy lesson checkpoints",()=>{
    expect(hanziCategories.single).toContain("女");
    expect(hanziCategories.double).toContain("好");
    expect(hanziCategories.double).not.toContain("森");
    expect(characters.休.parts).toEqual(["亻","木"]);
    expect(restoreNotebook(undefined,{index:9,stage:"memory"})).toMatchObject({
      category:"double",lessons:{single:{index:8},double:{index:1,stage:"memory"}},
    });
  });
  it("activates the latest selection while keeping older saved associations editable",()=>{
    const initial=saveAssociation([],"明","Солнце и луна.","Русский");
    const card=initial[0];
    const second=updateCardAssociation(initial,card.id,"Два светила.","Русский")!;
    const third=updateCardAssociation(second,card.id,"Яркая ночь.","Русский")!;
    expect(third[0].id).toBe(card.id);
    expect(third[0].associations.map(item=>item.text)).toEqual(["Яркая ночь.","Два светила.","Солнце и луна."]);
    expect(initial[0].associations[0].text).toBe("Солнце и луна.");
    const current=third[0].associations[0];
    expect(updateCardAssociation(third,card.id,"  яркая ночь! ","English")).toBe(third);
    expect(updateCardAssociation(third,card.id,"Старая правка","Русский","missing")).toBeUndefined();
    const changed=updateCardAssociation(third,card.id,"Ночное небо.","English",current.id)!;
    expect(changed[0].associations[0]).toEqual({...current,text:"Ночное небо.",updatedAt:expect.any(String)});
    const [removed]=removeAssociation(changed,current.id);
    expect(activeAssociations(removed,"one").map(item=>item.text)).toEqual(["Два светила."]);
    expect(removed.associationOptions).toEqual([changed[0].associations[0]]);
  });
  it("preserves the active legacy association and recovers distinct records from the technical backup",()=>{
    const [card]=saveAssociation([],"明","Солнце и луна.","Русский");
    const first={...card.associations[0],savedAt:"2025-01-01T00:00:00Z",updatedAt:"2025-03-01T00:00:00Z"};
    const second={...first,id:"second",text:"Яркая ночь",savedAt:"2025-02-01T00:00:00Z",updatedAt:undefined};
    const ambiguous={...card,id:"ambiguous",char:"人",associations:[first,{...second,updatedAt:first.updatedAt}]};
    const notebook={...emptyNotebook,cards:[{...card,associations:[first]},ambiguous],legacyAssociationBackup:{[card.id]:[first,second]},translations:{"明":"яркий"}};
    const migrated=restoreNotebook(notebook);
    expect(migrated.cards.map(item=>item.associations)).toEqual([[first,second],ambiguous.associations]);
    expect(migrated.legacyAssociationBackup).toBe(notebook.legacyAssociationBackup);
    expect(migrated.translations).toBe(notebook.translations);
    expect(restoreNotebook(migrated)).toBe(migrated);
  });
  it("switches active modes and regenerates only unsaved options",()=>{
    const [original]=saveAssociation([],"明","Первый образ","Русский");
    const [withSecond]=updateCardAssociation([original],original.id,"Второй образ","Русский")!;
    const initial=replaceAssociationOptions(withSecond,["Третий образ"],"Русский");
    const regenerated=replaceAssociationOptions(initial,["Четвёртый образ","Первый образ"],"Русский");
    expect(regenerated.associations).toBe(initial.associations);
    expect(regenerated.associationOptions?.map(item=>item.text)).toEqual(["Четвёртый образ"]);
    expect(activeAssociations(regenerated,"one").map(item=>item.text)).toEqual(["Второй образ"]);
    expect(activeAssociations(regenerated,"all").map(item=>item.text)).toEqual(["Второй образ","Первый образ"]);
    const [activated]=updateCardAssociation([regenerated],original.id,"Первый образ","Русский")!;
    expect(activated.associations.map(item=>item.id)).toEqual([original.associations[0].id,withSecond.associations[0].id]);
    const [removedGray]=removeAssociation([activated],withSecond.associations[0].id);
    expect(activeAssociations(removedGray,"one")).toEqual(original.associations);
    expect(JSON.parse(JSON.stringify(removedGray)).associationOptions).toHaveLength(2);
  });
});
