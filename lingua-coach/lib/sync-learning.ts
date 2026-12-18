import type {Store} from "./session";
import {normalize} from "./vocabulary";

export type LearningEvent={target:string;kind:"stats"|"error"|"hanziProgress";counts:Record<string,number>;last?:string};
export const statsTarget=(language:string,term:string)=>JSON.stringify(["word",JSON.stringify([language,normalize(term)])]);

export function recordLearningChanges(before:Store,after:Store):Store {
  const statTargets={...before.statTargets};
  if (before.vocabulary!==after.vocabulary) {
    for (const word of before.vocabulary) statTargets[word.id] ??=statsTarget(word.language,word.term);
    for (const word of after.vocabulary) statTargets[word.id]=statsTarget(word.language,word.term);
  }
  if (before.hanziNotebook?.cards!==after.hanziNotebook?.cards) {
    for (const card of before.hanziNotebook?.cards ?? []) statTargets[card.id] ??=JSON.stringify(["hanzi",normalize(card.char)]);
    for (const card of after.hanziNotebook?.cards ?? []) statTargets[card.id]=JSON.stringify(["hanzi",normalize(card.char)]);
  }
  if (before.stats===after.stats && before.errors===after.errors && before.hanziProgress===after.hanziProgress) {
    return before.vocabulary===after.vocabulary && before.hanziNotebook?.cards===after.hanziNotebook?.cards ? after : {...after,statTargets};
  }
  const events={...before.learningEvents};
  const targets=new Map([...before.vocabulary,...after.vocabulary].map(word=>[word.id,statsTarget(word.language,word.term)]));
  function add(kind:LearningEvent["kind"],target:string,old:Record<string,number|undefined>,next:Record<string,number|undefined>,last?:string) {
    const counts=Object.fromEntries(Object.entries(next).flatMap(([name,value])=>{
      const increase=(value ?? 0)-(old[name] ?? 0);
      return increase>0 ? [[name,increase]] : [];
    }));
    if (Object.keys(counts).length || last) events[crypto.randomUUID()]={kind,target,counts,last};
  }
  for (const [id,value] of Object.entries(after.stats)) {
    const old=before.stats[id];
    if (old===value) continue;
    const {shown,success,failed,lastUsed}=value;
    add("stats",targets.get(id) ?? statTargets[id] ?? id,{shown:old?.shown,success:old?.success,failed:old?.failed},{shown,success,failed},
      lastUsed && lastUsed!==old?.lastUsed ? lastUsed : undefined);
  }
  for (const [id,value] of Object.entries(after.errors)) add("error",id,{total:before.errors[id]},{total:value});
  for (const [id,value] of Object.entries(after.hanziProgress ?? {})) {
    const old=before.hanziProgress?.[id];
    if (old===value) continue;
    const numeric=(item:typeof old)=>({
      attempts:item?.attempts,successes:item?.successes,guidedSuccesses:item?.guidedSuccesses,memorySuccesses:item?.memorySuccesses,
      ...Object.fromEntries(Object.entries(item?.errors ?? {}).map(([name,n])=>["error:"+name,n])),
    });
    add("hanziProgress",id,numeric(old),numeric(value),value.last!==old?.last ? value.last : undefined);
  }
  return {...after,learningEvents:events,statTargets};
}

export function latestDate(left:string|null|undefined,right:string|null|undefined) {
  const l=left ? Date.parse(left) : NaN,r=right ? Date.parse(right) : NaN;
  return Number.isFinite(r) && (!Number.isFinite(l) || r>l) ? right : Number.isFinite(l) ? left : null;
}
