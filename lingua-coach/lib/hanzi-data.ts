import {characters,type StrokeData} from "./hanzi";
import {hdeGlyph} from "./hde";
import type {Structure} from "./hanzi-structure";

const local=new Set([...Object.keys(characters),..."电脑计算机息瓶品晶"]);
const requests=new Map<string,Promise<StrokeData>>();
const waiting:(()=>void)[]=[];
let running=0;

async function download<T>(url:string):Promise<T> {
  const cache=await globalThis.caches?.open("lingva-hanzi-mmh-744bb05-hwd-2.0.1").catch(()=>undefined);
  const cached=await cache?.match(url).catch(()=>undefined);
  if (cached) return cached.json() as Promise<T>;
  const response=await fetch(url);
  if (!response.ok) throw new Error("Hanzi data unavailable");
  const copy=cache ? response.clone() : undefined;
  const data=await response.json() as T;
  if (copy) void cache?.put(url,copy).catch(()=>undefined);
  return data;
}

export function loadCharacter(char:string) {
  const cached=requests.get(char);
  if (cached) return cached;
  const encoded=encodeURIComponent(char);
  const url=local.has(char) ? `/hanzi/${encoded}.json` : `https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/${encoded}.json`;
  const request=new Promise<StrokeData>((resolve,reject)=>{
    const start=()=>{
      running++;
      void hdeGlyph(char).catch(()=>undefined).then(data=>data ?? download<StrokeData>(url)).then(data=>{
        if (!data.strokes?.length || data.strokes.length!==data.medians?.length ||
            !data.strokes.every(path=>typeof path==="string") ||
            !data.medians.every(path=>Array.isArray(path) && path.length>=2 && path.every(point=>Array.isArray(point) && point.length===2 && point.every(Number.isFinite)))) {
          throw new Error("Invalid stroke data");
        }
        resolve(data);
      }).catch(reject).finally(()=>{running--;waiting.shift()?.();});
    };
    if (running<4) start(); else waiting.push(start);
  }).catch(error=>{requests.delete(char);throw error;});
  requests.set(char,request);
  return request;
}

let structure:Promise<Record<string,Structure>>|undefined;
export function loadStructures() {
  return structure ??= download<Record<string,Structure>>("/hanzi/structure.json?v=2").catch(error=>{structure=undefined;throw error;});
}
