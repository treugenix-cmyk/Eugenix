import {describe,expect,it} from "vitest";
import {applyOptionFields,openOptionDraft,toggleOption,updateOptionDraft} from "../lib/dictionary-options";
import {activeAssociations,replaceAssociationOptions,saveAssociation,updateCardAssociation} from "../lib/hanzi-mnemonics";

describe("dictionary list drafts",()=>{
  it("previews changes without modifying saved choices and rejects responses after cancel or switch",()=>{
    const original={selected:["старый"],suggestions:["старый","ещё"]};
    const opened=openOptionDraft(1,"translation",original);
    const draft=updateOptionDraft(opened,1,value=>({...value,selected:toggleOption(toggleOption(value.selected,"старый"),"свой")}))!;
    expect(draft.value.selected).toEqual(["свой"]);
    expect(original.selected).toEqual(["старый"]);
    expect(updateOptionDraft(null,1,()=>draft.value)).toBeUndefined();
    expect(updateOptionDraft(openOptionDraft(2,"translation",original),1,()=>draft.value)).toBeUndefined();
  });

  it("confirms only the edited fields and detects conflicts without changing the draft",()=>{
    const original={selected:["старый"],translation:"перевод"};
    const draft=openOptionDraft(1,"synonym",original);
    const edited=updateOptionDraft(draft,1,value=>({...value,selected:["новый"]}))!;
    const current={...original,translation:"обновлённый перевод"};
    expect(applyOptionFields(current,original,edited.value,["selected"])).toEqual({selected:["новый"],translation:"обновлённый перевод"});
    expect(applyOptionFields({...current,selected:[]},original,edited.value,["selected"])).toBeUndefined();
    expect(edited.value.selected).toEqual(["новый"]);
  });

  it("previews association activation and regeneration while retaining the original order for cancel",()=>{
    const [first]=saveAssociation([],"明","Первый образ","Русский");
    const [original]=updateCardAssociation([first],first.id,"Второй образ","Русский")!;
    const draft=openOptionDraft(1,"association",original);
    const active=updateOptionDraft(draft,1,card=>updateCardAssociation([card],card.id,"Первый образ","Русский")?.[0])!;
    const regenerated=updateOptionDraft(active,1,card=>replaceAssociationOptions(card,["Третий образ"],"Русский"))!;
    expect(activeAssociations(regenerated.value,"one")[0].text).toBe("Первый образ");
    expect(regenerated.value.associations.map(item=>item.text)).toEqual(["Первый образ","Второй образ"]);
    expect(regenerated.value.associationOptions?.[0].text).toBe("Третий образ");
    expect(draft.original.associations.map(item=>item.text)).toEqual(["Второй образ","Первый образ"]);
    expect(draft.original.associationOptions).toBeUndefined();
  });
});
