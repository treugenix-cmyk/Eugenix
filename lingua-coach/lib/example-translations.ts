const storageKey = "lingua-example-translations-v1";
const pending = new Map<string, Promise<string>>();

export function exampleTranslationKey(text:string, source:string, native:string) {
  return JSON.stringify([source,native,text]);
}

function readCache():Record<string,string> {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

export function getExampleTranslation(key:string, translate:()=>Promise<string>):Promise<string> {
  const cached=readCache()[key];
  if (typeof cached==="string" && cached) return Promise.resolve(cached);
  const existing=pending.get(key);
  if (existing) return existing;
  const request=Promise.resolve().then(translate).then(result=>{
    const text=result.trim();
    if (!text) throw new Error("Пустой перевод");
    try {
      const entries=Object.entries({...readCache(),[key]:text}).slice(-500);
      localStorage.setItem(storageKey,JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // The translation remains available in the current view.
    }
    return text;
  }).finally(()=>pending.delete(key));
  pending.set(key,request);
  return request;
}
