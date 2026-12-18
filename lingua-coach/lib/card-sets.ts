export type SetLanguage="en"|"zh";
export type StudyMode="lesson"|"test"|"dialogue";
export type CardSet={id:string;name:string;language:SetLanguage;createdAt:string;updatedAt:string};
export type CardLink={setId:string;cardId:string;addedAt:string};
export type CardSets={sets:CardSet[];links:CardLink[];filters:Partial<Record<`${SetLanguage}:${StudyMode}`,string[]>>};
export const emptyCardSets:CardSets={sets:[],links:[],filters:{}};
export const ALL="all", UNSET="unset";
export const systemSetLabels={all:"Все слова",unset:"Слова, не находящиеся ни в одном из наборов"} as const;
export const setLabels={en:"Английский",zh:"Китайский"} as const;
export const membership=(data:CardSets,cardId:string,language:SetLanguage)=>data.sets.filter(set=>set.language===language && data.links.some(link=>link.cardId===cardId && link.setId===set.id)).map(set=>set.id);
export function updateMembership(data:CardSets,cardIds:string[],language:SetLanguage,ids:string[],append=false):CardSets {
  const valid=new Set(data.sets.filter(set=>set.language===language).map(set=>set.id));
  const selected=ids.filter(id=>valid.has(id));
  const cards=new Set(cardIds);
  const links=data.links.filter(link=>append || !cards.has(link.cardId) || !valid.has(link.setId) || selected.includes(link.setId));
  const known=new Set(links.map(link=>JSON.stringify([link.cardId,link.setId])));
  const addedAt=new Date().toISOString();
  for (const cardId of cards) for (const setId of new Set(selected)) {
    if (!known.has(JSON.stringify([cardId,setId]))) links.push({cardId,setId,addedAt});
  }
  return {...data,links};
}
export function selectCards<T extends {id:string}>(cards:T[],data:CardSets,language:SetLanguage,selected:string[]) {
  const valid=new Set(data.sets.filter(set=>set.language===language).map(set=>set.id));
  const grouped=new Map<string,string[]>();
  for (const link of data.links) if (valid.has(link.setId)) {
    const members=grouped.get(link.cardId) ?? [];
    members.push(link.setId);grouped.set(link.cardId,members);
  }
  return cards.filter(card=>{
    if (selected.includes(ALL)) return true;
    const ids=grouped.get(card.id) ?? [];
    return ids.some(id=>selected.includes(id)) || (!ids.length && selected.includes(UNSET));
  });
}
export function pruneSets(data:CardSets,en:string[],zh:string[]):CardSets {
  const cards={en:new Set(en),zh:new Set(zh)};
  const languages=new Map(data.sets.map(set=>[set.id,set.language]));
  const links=data.links.filter(link=>{
    const language=languages.get(link.setId);
    return language && cards[language].has(link.cardId);
  });
  const filters={...data.filters};
  for (const key of Object.keys(filters) as (keyof typeof filters)[]) {
    filters[key]=filters[key]?.filter(id=>id===ALL || id===UNSET || languages.get(id)===key.split(":")[0]);
  }
  return {...data,links,filters};
}
export const selection=(data:CardSets,language:SetLanguage,mode:StudyMode)=>data.filters[`${language}:${mode}`] ?? [ALL];
export function changeSelection(current:string[],id:string) {
  return current.includes(id) ? current.filter(value=>value!==id) : id===ALL ? [ALL] : [...current.filter(value=>value!==ALL),id];
}
export function saveSet(data:CardSets,name:string,language:SetLanguage,id?:string):CardSets|undefined {
  const clean=name.trim();
  const key=(name:string)=>name.normalize("NFKC").toLowerCase();
  if (!clean || Object.values(systemSetLabels).some(label=>key(label)===key(clean)) ||
    data.sets.some(set=>set.id!==id && set.language===language && key(set.name)===key(clean))) return;
  const now=new Date().toISOString();
  return {...data,sets:id ? data.sets.map(set=>set.id===id ? {...set,name:clean,updatedAt:now} : set)
    : [...data.sets,{id:crypto.randomUUID(),name:clean,language,createdAt:now,updatedAt:now}]};
}
export function deleteSet(data:CardSets,id:string):CardSets {
  const filters={...data.filters};
  for (const key of Object.keys(filters) as (keyof typeof filters)[]) filters[key]=filters[key]?.filter(value=>value!==id);
  return {sets:data.sets.filter(set=>set.id!==id),links:data.links.filter(link=>link.setId!==id),filters};
}
