import keys from "./kangxi.json";
import type {StrokeData} from "./hanzi";

const root="/hde/1.0";
export type HdeGroup={key:string;component:string;label:string|null;strokes:number[];baseColor:string;textColor:string};
type HdeDictionary={
  pinyin:string[];
  ru?:{
    L1?:string|null;
    L2?:Record<string,string[]>|null;
    readings?:Record<string,{text:string;flags:string[]}[]>;
  };
};
export type HdeApi={
  has:(char:string)=>boolean;
  getCharacter:(char:string)=>Promise<{graphics:StrokeData;mnemonics:unknown[]}>;
  getDictionary:(char:string)=>Promise<HdeDictionary>;
  decompose:(char:string,options:{theme:"light"|"dark"})=>Promise<{groups:HdeGroup[]}>;
};
type HdeModule={createHanziApi:(read:(path:string)=>Promise<unknown>)=>Promise<HdeApi>};
let api:Promise<HdeApi>|undefined;

function loadApi() {
  return api ??= (async()=>{
    const host=window as Window & {HDE?:HdeModule};
    if (!host.HDE) await new Promise<void>((resolve,reject)=>{
      const script=document.createElement("script");
      script.src=root+"/bundle.js";
      script.onload=()=>resolve();
      script.onerror=()=>{script.remove();reject(new Error("HDE runtime unavailable"));};
      document.head.append(script);
    });
    if (!host.HDE) throw new Error("HDE runtime unavailable");
    return host.HDE.createHanziApi(async path=>{
      const response=await fetch(root+"/data/"+path);
      if (!response.ok) throw new Error("HDE data unavailable");
      return response.json();
    });
  })().catch(error=>{api=undefined;throw error;});
}

export async function hdeGlyph(char:string):Promise<(StrokeData & {hde:{light:HdeGroup[];dark:HdeGroup[]}})|undefined> {
  const instance=await loadApi();
  if (!instance.has(char)) return;
  const {graphics}=await instance.getCharacter(char);
  const [light,dark]=await Promise.all((["light","dark"] as const).map(async theme=>
    (await instance.decompose(char,{theme}).catch(()=>undefined))?.groups ?? [],
  ));
  return {...graphics,hde:{light,dark}};
}

export function dictionaryEntry(entry:HdeDictionary) {
  const pinyin=entry.pinyin.filter(Boolean).join(", ");
  const meanings=new Set<string>();
  if (typeof entry.ru?.L1==="string" && entry.ru.L1.trim()) meanings.add(entry.ru.L1.trim());
  for (const reading of entry.pinyin) {
    const reviewed=entry.ru?.L2?.[reading] ?? [];
    const candidates=entry.ru?.readings?.[reading]?.filter(item=>!item.flags.includes("cross_reference")) ?? [];
    for (const text of reviewed.length ? reviewed : candidates.slice(0,2).map(item=>item.text)) {
      if (text.trim()) meanings.add(text.trim());
    }
  }
  return {pinyin,translations:[...meanings].slice(0,6)};
}

export async function hdeWord(term:string) {
  if (Array.from(term).length!==1) return;
  const instance=await loadApi();
  if (instance.has(term)) return dictionaryEntry(await instance.getDictionary(term));
}

export async function hdeMnemonicComponents(term:string) {
  const glyphs=await Promise.all(Array.from(term,char=>hdeGlyph(char).catch(()=>undefined)));
  return glyphs.flatMap(data=>data?.hde.light.map(group=>({...group,label:group.label || (keys as Record<string,string>)[group.component]})).flatMap(group=>group.label
    ? [{char:group.component.slice(0,8),meaning:group.label.slice(0,100)}] : []) ?? []).slice(0,96);
}
