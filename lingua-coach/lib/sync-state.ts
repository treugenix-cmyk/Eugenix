import {z} from "zod";
import type {Store} from "./session";
import type {VoiceEntry,VoiceSettings} from "./voice-config";
import {examplesOf,suggestionKey,translationsOf} from "./dictionary-suggestions";
import {lexicalKey} from "./english-lexical";
import {latestDate} from "./sync-learning";
import {normalize,setWordTranslation,withWordExamples} from "./vocabulary";
import {emptyCardSets,pruneSets} from "./card-sets";
import {cleanTranslation,emptyNotebook,mnemonicKey} from "./hanzi-mnemonics";

export const SYNC_PAGE=10;
const knownKinds=new Set(["word","hanzi","translation","examples","associationBackup","set","link","history","dialogue","voiceHistory",
  "stats","error","hanziProgress","learningEvent","topic","filter","settings","voiceSettings","notebook","testResults","practiceResults","store"]);
function knownKey(value:string) {
  try {
    const parsed:unknown=JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.length!==2 || !knownKinds.has(parsed[0])) return false;
    const [kind,id]=parsed;
    if (kind==="store") return ["theme","hanziLesson","cardLesson","dialog"].includes(id);
    if (kind==="notebook") return ["settings","associationMode","category","lessons"].includes(id);
    if (kind==="link" || (["testResults","practiceResults"].includes(kind) && Array.isArray(id))) return Array.isArray(id) && id.every(part=>typeof part==="string" || typeof part==="number");
    return typeof id==="string" && !["__proto__","constructor","prototype"].includes(id);
  } catch {return false;}
}
export const syncChanges=z.array(z.object({
  key:z.string().min(1).max(650).refine(knownKey),before:z.json(),after:z.json(),initial:z.boolean().optional(),
})).min(1).max(100);
export type Change=z.infer<typeof syncChanges>[number];
type Json=z.infer<ReturnType<typeof z.json>>;
type ObjectValue={ [key:string]:Json };
export type Records=Record<string,Json>;
export type Conflict={key:string;field:string;server:Json;incoming:Json};
export type UserData={store:Store;voice:{settings:VoiceSettings;history:VoiceEntry[]}};

const encode=(value:unknown):Json=>JSON.parse(JSON.stringify(value ?? null));
const key=(kind:string,id:unknown)=>JSON.stringify([kind,id]);
const stable=(value:Json):string=>{
  if (Array.isArray(value)) return "["+value.map(stable).join(",")+"]";
  if (value && typeof value==="object") return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+stable(value[k])).join(",")+"}";
  return JSON.stringify(value);
};
const equal=(left:Json,right:Json)=>left===right || stable(left)===stable(right);
function shortHash(text:string) {
  let value=2166136261;
  for (let index=0;index<text.length;index++) value=Math.imul(value^text.charCodeAt(index),16777619);
  return (value>>>0).toString(16);
}
const isObject=(value:Json):value is ObjectValue=>!!value && typeof value==="object" && !Array.isArray(value);

// v1 entries remain readable for migration. v2 never projects device-local entries.
export function sharedKey(entry:string) {
  if (!knownKey(entry)) return false;
  return !["topic","filter","settings","voiceSettings","notebook","store","voiceHistory"].includes(JSON.parse(entry)[0]);
}
const ipa=(text:string)=>text.normalize("NFC").trim().replace(/^[/\[]|[/\]]$/g,"").trim().replace(/ɡ/g,"g").replace(/\s+/g," ");
function sharedWord(value:Store["vocabulary"][number]) {
  const variants=value.translationDetails ? translationsOf(value) : value.translation.split(",").map(text=>text.trim()).filter(Boolean)
    .map(text=>({text,kind:"translation" as const}));
  const lang=value.translationDetails?.language;
  const translated=setWordTranslation(value,variants.length ? {language:!lang || lang==="auto" ? "ru" : lang,variants} : undefined);
  const word=withWordExamples(translated,examplesOf(value));
  delete word.optionBank;
  if (word.englishLexical) word.englishLexical={...word.englishLexical,key:"",ipa:ipa(word.englishLexical.ipa).replace(/g/g,"ɡ")};
  if (word.ipaOverride) word.ipaOverride=ipa(word.ipaOverride).replace(/g/g,"ɡ");
  return word;
}
function normalizeRecord(entry:string,value:Json):Json {
  const kind=JSON.parse(entry)[0];
  if (kind==="translation" && typeof value==="string") {
    return cleanTranslation(value).split(",").map(text=>text.trim()).filter(Boolean);
  }
  if (!isObject(value)) return value;
  switch (kind) {
    case "word": return typeof value.term==="string" && typeof value.translation==="string" && typeof value.example==="string"
      ? encode(sharedWord(value as unknown as Store["vocabulary"][number])) : value;
    case "hanzi": {
      const next={...value};
      delete next.optionBank;
      delete next.parts;
      delete next.associationOptions;
      if (typeof next.pinyin==="string") next.pinyin=next.pinyin.normalize("NFC").trim().replace(/\s+/g," ");
      return next;
    }
    case "examples":
      return Array.isArray(value.selected) || typeof value.active!=="string" ? value : {...value,selected:[value.active]};
    case "dialogue":
      return Array.isArray(value.messages) ? {...value,messages:value.messages.map(item=>{
        if (!isObject(item) || typeof item.id!=="string" || typeof item.text!=="string") return item;
        const at=typeof item.position==="number" ? item.position : Number(item.id.split("-").at(-1));
        const position=Number.isSafeInteger(at) ? at : 0;
        return {...item,id:JSON.stringify([position,item.role,shortHash(item.text)]),position};
      }).sort((a,b)=>(isObject(a) && typeof a.position==="number" ? a.position : 0)-
        (isObject(b) && typeof b.position==="number" ? b.position : 0))} : value;
    default:return value;
  }
}

export function toRecords({store}:UserData):Records {
  const records:Records=Object.create(null);
  const add=(kind:string,id:unknown,value:unknown)=>{if (value!==undefined) records[key(kind,id)]=normalizeRecord(key(kind,id),encode(value));};
  const wordKeys=new Map<string,string>(Object.entries(store.statTargets ?? {}));
  for (const word of store.vocabulary) {
    const id=JSON.stringify([word.language,normalize(word.term)]);
    wordKeys.set(word.id,key("word",id));
    add("word",id,word);
  }
  const notebook=store.hanziNotebook;
  for (const card of notebook?.cards ?? []) {
    const id=normalize(card.char);
    wordKeys.set(card.id,key("hanzi",id));
    add("hanzi",id,card);
    add("translation",id,notebook?.translations?.[card.char] ?? card.meaning);
    add("examples",id,notebook?.exampleBanks?.[card.char]);
    add("associationBackup",id,notebook?.legacyAssociationBackup?.[card.id]);
  }
  const setKeys=new Map<string,string>();
  for (const set of store.cardSets?.sets ?? []) {
    const id=JSON.stringify([set.language,normalize(set.name)]);
    setKeys.set(set.id,key("set",id));add("set",id,set);
  }
  for (const link of store.cardSets?.links ?? []) {
    const card=wordKeys.get(link.cardId);
    const set=setKeys.get(link.setId);
    if (card && set) add("link",[set,card],{addedAt:link.addedAt});
  }
  for (const item of store.history) add("history",item.id,item);
  for (const item of store.dialogues ?? []) add("dialogue",item.id,item);
  const events=Object.entries(store.learningEvents ?? {});
  const totals=new Map<string,Record<string,number>>();
  for (const [id,event] of events) {
    add("learningEvent",id,event);
    const entry=key(event.kind,event.target);
    const total=totals.get(entry) ?? {};
    for (const [name,count] of Object.entries(event.counts)) total[name]=(total[name] ?? 0)+count;
    totals.set(entry,total);
  }
  for (const [id,value] of Object.entries(store.stats)) {
    const target=wordKeys.get(id) ?? id,total=totals.get(key("stats",target));
    add("stats",target,{shown:Math.max(0,value.shown-(total?.shown ?? 0)),success:Math.max(0,value.success-(total?.success ?? 0)),
      failed:Math.max(0,value.failed-(total?.failed ?? 0)),lastUsed:value.lastUsed});
  }
  for (const [id,value] of Object.entries(store.errors)) add("error",id,Math.max(0,value-(totals.get(key("error",id))?.total ?? 0)));
  for (const [id,value] of Object.entries(store.hanziProgress ?? {})) {
    const total=totals.get(key("hanziProgress",id)) ?? {};
    const {attempts,successes,guidedSuccesses,memorySuccesses,errors,last}=value;
    const base={attempts:Math.max(0,attempts-(total.attempts ?? 0)),successes:Math.max(0,successes-(total.successes ?? 0)),
      guidedSuccesses:Math.max(0,(guidedSuccesses ?? 0)-(total.guidedSuccesses ?? 0)),
      memorySuccesses:Math.max(0,(memorySuccesses ?? 0)-(total.memorySuccesses ?? 0)),
      errors:Object.fromEntries(Object.entries(errors).map(([name,count])=>[name,Math.max(0,count-(total["error:"+name] ?? 0))])),last};
    add("hanziProgress",id,base);
  }
  for (const kind of ["testResults","practiceResults"] as const) {
    const seen=new Map<string,number>();
    for (const item of notebook?.[kind] ?? []) {
      const {id,attemptId,...result}=item;
      const signature=stable(encode([wordKeys.get(id) ?? id,result]));
      const count=seen.get(signature) ?? 0;
      seen.set(signature,count+1);
      add(kind,attemptId ?? [item.date,wordKeys.get(id) ?? id,shortHash(signature),count],{...item,id:wordKeys.get(id) ?? id});
    }
  }
  return records;
}

export function fromRecords(records:Records,fallback:UserData):UserData {
  const store:Store={...fallback.store,vocabulary:[],history:[],dialogues:[],stats:{},errors:{},learningEvents:{},statTargets:{...fallback.store.statTargets},
    hanziProgress:{},settings:{...fallback.store.settings},cardSets:{...emptyCardSets,sets:[],links:[],filters:{...fallback.store.cardSets?.filters}},
    hanziNotebook:{...emptyNotebook,...fallback.store.hanziNotebook,cards:[],translations:{},exampleBanks:{},legacyAssociationBackup:{},testResults:[],practiceResults:[]}};
  const notebook=store.hanziNotebook!,sets=store.cardSets!;
  const voice=fallback.voice;
  const localWords=new Map(fallback.store.vocabulary.map(word=>[key("word",JSON.stringify([word.language,normalize(word.term)])),word]));
  const localHanzi=new Map(fallback.store.hanziNotebook?.cards.map(card=>[normalize(card.char),card]));
  const ids=new Map<string,string>();
  const setIds=new Map<string,string>();
  for (const [entry,value] of Object.entries(records)) {
    if (!isObject(value) || !sharedKey(entry)) continue;
    const [kind]=JSON.parse(entry);
    if (kind==="set") {const set=value as unknown as typeof sets.sets[number];sets.sets.push(set);setIds.set(entry,set.id);}
    if (kind==="word") {
      const word={...value} as unknown as Store["vocabulary"][number];
      word.optionBank=localWords.get(entry)?.optionBank;
      if (word.englishLexical) word.englishLexical={...word.englishLexical,key:lexicalKey(word,voice.settings.language==="en-US" ? "en-US" : "en-GB")};
      store.vocabulary.push(word);ids.set(entry,word.id);store.statTargets![word.id]=entry;
    }
    if (kind==="hanzi") {
      const card={...value} as unknown as typeof notebook.cards[number],local=localHanzi.get(normalize(card.char));
      card.parts=local?.parts ?? [];
      card.optionBank=local?.optionBank;
      const savedMnemonics=new Set(card.associations.map(item=>mnemonicKey(item.text)));
      card.associationOptions=local?.associationOptions?.filter(item=>!savedMnemonics.has(mnemonicKey(item.text)));
      notebook.cards.push(card);ids.set(entry,card.id);store.statTargets![card.id]=entry;
    }
  }
  for (const [entry,value] of Object.entries(records)) {
    if (value===null || !sharedKey(entry)) continue;
    const [kind,id]=JSON.parse(entry);
    switch (kind) {
      case "translation": if (Array.isArray(value)) Object.assign(notebook.translations!,{[id]:value.join(", ")});break;
      case "examples": Object.assign(notebook.exampleBanks!,{[id]:value});break;
      case "associationBackup": if (ids.has(key("hanzi",id))) Object.assign(notebook.legacyAssociationBackup!,{[ids.get(key("hanzi",id))!]:value});break;
      case "link": if (setIds.has(id[0]) && ids.has(id[1]) && isObject(value)) sets.links.push({setId:setIds.get(id[0])!,cardId:ids.get(id[1])!,addedAt:String(value.addedAt)});break;
      case "history": store.history.push(value as unknown as typeof store.history[number]);break;
      case "dialogue": store.dialogues!.push(value as unknown as NonNullable<Store["dialogues"]>[number]);break;
      case "learningEvent": Object.assign(store.learningEvents!,{[id]:value});break;
      case "stats": Object.assign(store.stats,{[ids.get(id) ?? id]:value});break;
      case "error": Object.assign(store.errors,{[id]:value});break;
      case "hanziProgress": Object.assign(store.hanziProgress!,{[id]:value});break;
      case "testResults":
      case "practiceResults": if (isObject(value)) notebook[kind as "testResults"|"practiceResults"]!.push({...value,id:ids.get(String(value.id)) ?? (Array.isArray(id) ? ids.get(id[1]) ?? value.id : value.id)} as unknown as NonNullable<typeof notebook.testResults>[number]);break;
    }
  }
  for (const event of Object.values(store.learningEvents!)) {
    const {kind,target,counts,last}=event;
    if (kind==="stats") {
      const id=ids.get(target) ?? target;
      const base=store.stats[id] ?? {shown:0,success:0,failed:0,lastUsed:null};
      store.stats[id]={shown:base.shown+(counts.shown ?? 0),success:base.success+(counts.success ?? 0),
        failed:base.failed+(counts.failed ?? 0),lastUsed:latestDate(base.lastUsed,last) ?? null};
    } else if (kind==="error") {
      store.errors[target]=(store.errors[target] ?? 0)+(counts.total ?? 0);
    } else if (kind==="hanziProgress") {
      const base=store.hanziProgress?.[target];
      const successes=(base?.successes ?? 0)+(counts.successes ?? 0);
      const errors={...base?.errors};
      for (const [field,count] of Object.entries(counts)) if (field.startsWith("error:")) {
        const name=field.slice(6) as keyof typeof errors;
        errors[name]=(errors[name] ?? 0)+count;
      }
      store.hanziProgress![target]={attempts:(base?.attempts ?? 0)+(counts.attempts ?? 0),successes,errors,
        guidedSuccesses:(base?.guidedSuccesses ?? 0)+(counts.guidedSuccesses ?? 0),
        memorySuccesses:(base?.memorySuccesses ?? 0)+(counts.memorySuccesses ?? 0),
        last:latestDate(base?.last,last) ?? "",status:successes>=3 ? "mastered" : successes ? "practiced" : "learning"};
    }
  }
  for (const [char,progress] of Object.entries(store.hanziProgress!)) {
    store.hanziProgress![char]={...progress,status:progress.successes>=3 ? "mastered" : progress.successes ? "practiced" : "learning"};
  }
  // Preserve selected sets and current exercise checkpoints using the merged IDs.
  const localSetIds=new Map(fallback.store.cardSets?.sets.map(set=>[set.id,setIds.get(key("set",JSON.stringify([set.language,normalize(set.name)]))) ?? set.id]));
  for (const field of Object.keys(sets.filters) as (keyof typeof sets.filters)[]) {
    sets.filters[field]=sets.filters[field]?.map(id=>localSetIds.get(id) ?? id);
  }
  store.cardSets=pruneSets(sets,store.vocabulary.filter(word=>word.language==="English").map(word=>word.id),notebook.cards.map(card=>card.id));
  return {store,voice};
}

export function changesBetween(base:Records,next:Records,initial=false):Change[] {
  return [...new Set([...Object.keys(base),...Object.keys(next)])].filter(sharedKey).flatMap(key=>{
    const before=base[key] ?? null,after=next[key] ?? null;
    return equal(before,after) ? [] : [{key,before,after,initial:initial || undefined}];
  });
}

// Concurrent changes to distinct fields merge. If two writers edited the same scalar,
// retain the accepted value and record the competing version for recovery.
function merge(before:Json,server:Json,incoming:Json,field:string,conflict:(field:string,server:Json,incoming:Json)=>void):Json {
  if (equal(server,incoming) || equal(incoming,before)) return server;
  if (equal(server,before)) return incoming;
  if (incoming===null && before!==null) {
    conflict(field,server,incoming);
    return null;
  }
  if (Array.isArray(server) && Array.isArray(incoming) && (before===null || Array.isArray(before))) {
    const member=(item:Json)=>isObject(item) && before!==null && typeof item.id==="string" ? "id:"+item.id
      : isObject(item) && typeof item.text==="string" ? "text:"+suggestionKey(item.text)
      : isObject(item) && typeof item.id==="string" ? "id:"+item.id : stable(item);
    const old=new Map((before ?? []).map(item=>[member(item),item]));
    const theirs=new Map(server.map(item=>[member(item),item]));
    const ours=new Map(incoming.map(item=>[member(item),item]));
    return [...new Set([...ours.keys(),...theirs.keys()])].flatMap(id=>{
      const result=merge(old.get(id) ?? null,theirs.get(id) ?? null,ours.get(id) ?? null,field+"."+id,conflict);
      return result===null ? [] : [result];
    });
  }
  if (isObject(server) && isObject(incoming) && (before===null || isObject(before))) {
    const old=before ?? {};
    return Object.fromEntries([...new Set([...Object.keys(server),...Object.keys(incoming),...Object.keys(old)])].flatMap(id=>{
      const result=merge(Object.hasOwn(old,id) ? old[id] : null,Object.hasOwn(server,id) ? server[id] : null,
        Object.hasOwn(incoming,id) ? incoming[id] : null,field+"."+id,conflict);
      return result===null && (!Object.hasOwn(server,id) || server[id]!==null) && (!Object.hasOwn(incoming,id) || incoming[id]!==null) ? [] : [[id,result]];
    }));
  }
  conflict(field,server,incoming);
  return server;
}

const itemKey=(item:Json)=>isObject(item) && typeof item.text==="string" ? suggestionKey(item.text)
  : isObject(item) && typeof item.id==="string" ? item.id : stable(item);
const marker=(entry:string,path:string,item:Json)=>"!deleted:"+JSON.stringify([entry,path,itemKey(item)]);

function markRemovals(records:Records,entry:string,before:Json,after:Json,path="") {
  if (Array.isArray(before) && (after===null || Array.isArray(after))) {
    const visible=new Set((after ?? []).map(itemKey));
    const previous=new Set(before.map(itemKey));
    for (const item of before) if (!visible.has(itemKey(item))) records[marker(entry,path,item)]=true;
    for (const item of after ?? []) if (!previous.has(itemKey(item))) delete records[marker(entry,path,item)];
  } else if (isObject(before) && (after===null || isObject(after))) {
    for (const [field,old] of Object.entries(before)) markRemovals(records,entry,old,after?.[field] ?? null,path+"."+field);
  }
}

function withoutRemoved(records:Records,entry:string,value:Json,path=""):Json {
  if (Array.isArray(value)) return value.filter(item=>!records[marker(entry,path,item)]);
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([field,item])=>[field,withoutRemoved(records,entry,item,path+"."+field)]));
  return value;
}

function legacyMaximum(left:Json,right:Json):Json {
  if (left===null) return right;
  if (right===null) return left;
  if (typeof left==="number" && typeof right==="number") return Math.max(left,right);
  if (isObject(left) && isObject(right)) {
    return Object.fromEntries([...new Set([...Object.keys(left),...Object.keys(right)])].map(field=>{
      if (field==="last" || field==="lastUsed") return [field,latestDate(typeof left[field]==="string" ? left[field] : null,
        typeof right[field]==="string" ? right[field] : null) ?? null];
      return [field,legacyMaximum(left[field] ?? null,right[field] ?? null)];
    }));
  }
  return left;
}

export function applyChanges(records:Records,changes:Change[],conflicts:Conflict[]) {
  for (const {key,before,after,initial} of changes) {
    if (!knownKey(key)) continue;
    if (!sharedKey(key)) continue;
    const kind=JSON.parse(key)[0];
    const current=Object.hasOwn(records,key) ? records[key] : null;
    if (["stats","error","hanziProgress"].includes(kind)) {
      records[key]=legacyMaximum(current,legacyMaximum(before,after));
      continue;
    }
    const old=normalizeRecord(key,before);
    const normalized=normalizeRecord(key,after);
    if (!initial && old!==null) markRemovals(records,key,old,normalized);
    const next=initial || before===null ? withoutRemoved(records,key,normalized) : normalized;
    if (initial && current===null && Object.hasOwn(records,key)) {
      // Older devices cannot resurrect a deleted card. The original operation remains in the journal.
      continue;
    }
    const derived=new Set(kind==="word" ? [".id",".translation",".example",".translationDetails.language",".englishLexical.key"] :
      kind==="examples" ? [".active"] : kind==="hanzi" && (initial || old===null) ? [".meaning"] : [".id",".savedAt",".createdAt",".updatedAt",".addedAt"]);
    const merged=merge(old,current,next,"",(field,server,incoming)=>{
      if (!derived.has(field) && !/\.(id|savedAt|createdAt|updatedAt)$/.test(field) &&
        !conflicts.some(conflict=>conflict.key===key && conflict.field===field && equal(conflict.server,server) && equal(conflict.incoming,incoming))) {
        conflicts.push({key,field,server,incoming});
      }
    });
    if (kind==="hanzi" && (initial || old===null) && isObject(merged) && isObject(current) && isObject(next) &&
      typeof current.meaning==="string" && typeof next.meaning==="string") {
      records[key]=normalizeRecord(key,{...merged,meaning:cleanTranslation([current.meaning,next.meaning].join(", "))});
      continue;
    }
    records[key]=normalizeRecord(key,merged);
  }
}
