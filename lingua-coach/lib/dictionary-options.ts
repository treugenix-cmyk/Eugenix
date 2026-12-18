import {suggestionKey,type SuggestionResponse} from "./dictionary-suggestions";

export type OptionKind="translation"|"synonym"|"example"|"phrase";
export type OptionBank=Partial<Record<OptionKind,{key:string;items:string[];phraseDetails?:SuggestionResponse["phraseDetails"]}>>;
export const uniqueOptions=(items:readonly string[])=>[...new Map(items.map(text=>[suggestionKey(text),text.trim()] as const).filter(([key])=>key)).values()];
export function toggleOption(items:readonly string[],text:string) {
  const key=suggestionKey(text);
  if (!key) return [...items];
  return items.some(item=>suggestionKey(item)===key)
    ? items.filter(item=>suggestionKey(item)!==key) : [...items,text.trim()];
}

export function editExampleTranslation<T extends {translation:string;translationRemoved?:boolean}>(example:T,text:string):T {
  const translation=text.trim();
  return {...example,translation,translationRemoved:!translation};
}

export type OptionDraft<P,S>={id:number;panel:P;original:S;value:S};

export function openOptionDraft<P,S>(id:number,panel:P,value:S):OptionDraft<P,S> {
  return {id,panel,original:value,value};
}

export function updateOptionDraft<P,S>(draft:OptionDraft<P,S>|null,id:number,update:(value:S)=>S|undefined) {
  if (!draft || draft.id!==id) return;
  const value=update(draft.value);
  return value===undefined ? undefined : {...draft,value};
}

// Apply only fields changed by this list, retaining concurrent edits to unrelated fields.
export function applyOptionFields<S extends object>(current:S,original:S,value:S,fields:readonly (keyof S)[]):S|undefined {
  const changed=fields.filter(key=>value[key]!==original[key]);
  if (changed.some(key=>current[key]!==original[key])) return;
  if (!changed.length) return current;
  const next={...current};
  for (const key of changed) next[key]=value[key];
  return next;
}
