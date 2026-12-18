import { characters, gloss, type HanziCategory, type HanziLesson, type LessonCharacter } from "./hanzi";
import type { Settings } from "./schema";
import { restoreTestSettings, type TestResult, type TestSettings } from "./hanzi-test";
import type {OptionBank} from "./dictionary-options";
import type { ExampleBank } from "./hanzi-examples";

type Native=Settings["native"];
export type Association={id:string;text:string;language:Native;savedAt:string;updatedAt?:string};
export type HanziCard={id:string;char:string;pinyin:string;meaning:string;language:Native;parts:readonly string[];savedAt:string;associations:Association[];examples?:string[];imported?:boolean;associationOptions?:Association[];optionBank?:OptionBank;synonyms?:string[];phrases?:string[]};
export type HanziNotebook={category:HanziCategory;lessons:Partial<Record<HanziCategory,HanziLesson>>;cards:HanziCard[];
  translations?:Record<string,string>;testSettings?:TestSettings;testResults?:TestResult[];practiceResults?:TestResult[];
  cardLesson?:{id?:string;glyph?:number;stage:HanziLesson["stage"];completed:string[]};
  associationMode?:"one"|"all";
  legacyAssociationBackup?:Record<string,Association[]>;
  exampleBanks?:Record<string,ExampleBank>};
export const emptyNotebook:HanziNotebook={category:"single",lessons:{},cards:[]};

export function restoreNotebook(notebook?:HanziNotebook,legacy?:HanziLesson):HanziNotebook {
  if (notebook) {
    const migrated=migrateAssociations(notebook);
    const current=migrated.testSettings;
    if (!current) return migrated;
    const testSettings=restoreTestSettings(current);
    return current.errorLimit===testSettings.errorLimit && Array.isArray(current.order) && current.order.length===testSettings.order.length &&
      current.order.every((hint,index)=>hint===testSettings.order[index]) ? migrated : {...migrated,testSettings};
  }
  if (!legacy) return emptyNotebook;
  const wasCompound=legacy.index>=8;
  return {
    ...emptyNotebook,
    category:wasCompound && legacy.index<11 ? "double" : "single",
    lessons:{
      single:wasCompound ? {index:8,stage:"study"} : legacy,
      double:{index:Math.min(3,Math.max(0,legacy.index-8)),stage:legacy.index>=8 && legacy.index<11 ? legacy.stage : "study"},
    },
  };
}

const builtIn:Partial<Record<LessonCharacter,Partial<Record<Native,string>>>>={
  休:{Русский:"Человек прислонился к дереву, чтобы отдохнуть.",English:"A person leans against a tree to rest."},
  明:{Русский:"Солнце и луна вместе освещают мир.",English:"The sun and moon shine together to make the world bright."},
  林:{Русский:"Два дерева рядом образуют небольшую рощу.",English:"Two trees side by side make a little grove."},
  好:{Русский:"Женщина и ребёнок делятся хорошей новостью.",English:"A woman and a child share some good news."},
  从:{Русский:"Один человек следует за другим.",English:"One person follows another."},
};

export const starterMnemonic=(char:LessonCharacter,native:Native)=>builtIn[char]?.[native] ?? "";
export const mnemonicKey=(text:string)=>text.normalize("NFKC").toLowerCase().trim().replace(/\s+/g," ").replace(/[.!?。！？]+$/u,"");

export function saveAssociation(cards:HanziCard[],char:LessonCharacter,text:string,language:Native):HanziCard[] {
  const clean=text.trim();
  const existing=cards.find(card=>card.char===char);
  if (existing) return updateCardAssociation(cards,existing.id,clean,language) ?? cards;
  if (!mnemonicKey(clean)) return cards;
  const savedAt=new Date().toISOString();
  const item={id:crypto.randomUUID(),text:clean,language,savedAt};
  return [...cards,{id:crypto.randomUUID(),char,pinyin:characters[char].pinyin,meaning:gloss(char,language),language,
    parts:characters[char].parts,savedAt,associations:[item]}];
}

export function updateCardAssociation(cards:HanziCard[],cardId:string,text:string,language:Native,id?:string):HanziCard[]|undefined {
  const card=cards.find(item=>item.id===cardId);
  const clean=text.trim();
  if (!card || !mnemonicKey(clean)) return;
  const key=mnemonicKey(clean);
  const current=id ? card.associations.find(item=>item.id===id) : card.associations.find(item=>mnemonicKey(item.text)===key);
  if (id && (!current || card.associations.some(item=>item.id!==id && mnemonicKey(item.text)===key))) return;
  if (current && (id ? current.text===clean : current===card.associations[0])) return cards;
  const proposed=card.associationOptions?.find(item=>mnemonicKey(item.text)===key);
  const now=new Date().toISOString();
  const association=current ? (id ? {...current,text:clean,updatedAt:now} : current) : {...proposed,id:proposed?.id ?? crypto.randomUUID(),language,text:clean,savedAt:now};
  const associations=id
    ? card.associations.map(item=>item.id===id ? association : item)
    : [association,...card.associations.filter(item=>item.id!==association.id)];
  return cards.map(item=>item.id===cardId ? {...item,associations,associationOptions:item.associationOptions?.filter(entry=>mnemonicKey(entry.text)!==key)} : item);
}

export function removeAssociation(cards:HanziCard[],id:string):HanziCard[] {
  return cards.map(card=>{
    const association=card.associations.find(item=>item.id===id);
    if (!association) return card;
    return {...card,associations:card.associations.filter(item=>item.id!==id),
      associationOptions:[...(card.associationOptions ?? []).filter(item=>mnemonicKey(item.text)!==mnemonicKey(association.text)),association]};
  });
}

export function activeAssociations(card:Pick<HanziCard,"associations">,mode:HanziNotebook["associationMode"]){
  return mode==="all" ? card.associations : card.associations.slice(0,1);
}

export function replaceAssociationOptions(card:HanziCard,texts:string[],language:Native):HanziCard {
  const seen=new Set(card.associations.map(item=>mnemonicKey(item.text)));
  const associationOptions=texts.flatMap(text=>{
    const key=mnemonicKey(text);
    if (!key || seen.has(key)) return [];
    seen.add(key);
    const old=card.associationOptions?.find(item=>mnemonicKey(item.text)===key);
    return [old ?? {id:crypto.randomUUID(),text:text.trim(),language,savedAt:new Date().toISOString()}];
  });
  return {...card,associationOptions};
}

function migrateAssociations(notebook:HanziNotebook):HanziNotebook {
  if (notebook.associationMode) return notebook;
  const cards=notebook.cards.map(card=>{
    const backup=notebook.legacyAssociationBackup?.[card.id] ?? [];
    const existing=new Set(card.associations.map(item=>mnemonicKey(item.text)));
    const ids=new Set(card.associations.map(item=>item.id));
    const historical=backup.filter(item=>{
      const key=mnemonicKey(item.text);
      if (!key || existing.has(key) || ids.has(item.id)) return false;
      existing.add(key);
      ids.add(item.id);
      return true;
    }).sort((left,right)=>(right.updatedAt ?? right.savedAt).localeCompare(left.updatedAt ?? left.savedAt));
    return historical.length ? {...card,associations:[...card.associations,...historical]} : card;
  });
  return {...notebook,associationMode:"one",cards};
}

export const cleanTranslation=(text:string)=>[...new Set(text.split(",").map(value=>value.trim().replace(/\s+/g," ")).filter(Boolean))].join(", ");
