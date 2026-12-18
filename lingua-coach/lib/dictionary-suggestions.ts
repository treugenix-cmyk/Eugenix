import { z } from "zod";
import { languages, phraseDetailsMapSchema, phraseDetailsSchema, maxWordExamples, maxWordTranslations, settingsSchema, type Word } from "./schema";
import { setWordTranslation, withWordExamples } from "./vocabulary";

export const suggestionRequest = z.object({
  action:z.literal("dictionary-suggestions"),
  preference:z.string().max(1200).optional(),
  kind:z.enum(["translation","example","synonym","phrase"]),
  term:z.string().trim().min(1).max(120),
  source:z.enum(languages),
  native:z.enum(languages),
  level:settingsSchema.shape.level,
  translations:z.array(z.string().max(240)).max(maxWordTranslations),
  examples:z.array(z.string().max(600)).max(maxWordExamples),
});
export type SuggestionRequest = z.infer<typeof suggestionRequest>;
export const suggestionResponse = z.object({
  items:z.array(z.string().trim().min(1).max(600)).max(8),
  phraseDetails:phraseDetailsMapSchema.optional(),
});
export type SuggestionResponse=z.infer<typeof suggestionResponse>;

export const phraseCacheKey=(language:string,term:string)=>JSON.stringify(["phrase-v1",language,term]);
export function isStudyPhrase(text:string,language:string) {
  const value=text.normalize("NFKC");
  if (language==="中文") return /\p{Script=Han}/u.test(value) && !/[\p{Script=Cyrillic}\p{Script=Latin}]/u.test(value);
  if (language==="English") return /\p{Script=Latin}/u.test(value) && !/[\p{Script=Cyrillic}\p{Script=Han}]/u.test(value);
  return true;
}

export const translationsOf=(word:Word)=>word.translationDetails?.variants ?? (word.translation ? [{text:word.translation,kind:"translation" as const}] : []);
export const examplesOf=(word:Word)=>word.examples ?? (word.example ? [{text:word.example,translation:""}] : []);
export const suggestionKey=(text:string)=>text.normalize("NFKC").toLowerCase().trim().replace(/[.!?。！？]+$/u,"").replace(/\s+/g," ");
export const sentence=(text:string)=>text.trim().replace(/[!?。！？]+$/u,"").replace(/\.+$/u,"") + ".";

export function addSuggestion(word:Word,kind:SuggestionRequest["kind"],text:string,native:SuggestionRequest["native"]):Word {
  if (kind==="translation") {
    const variants=translationsOf(word);
    if (variants.length>=maxWordTranslations || variants.some(item=>suggestionKey(item.text)===suggestionKey(text))) return word;
    const language=native==="Русский" ? "ru" : native==="English" ? "en" : "auto";
    return setWordTranslation(word,{language:word.translationDetails?.language ?? language,variants:[...variants,{text,kind:"translation"}]});
  }
  if (kind!=="example") return word;
  const examples=examplesOf(word);
  if (examples.length>=maxWordExamples || examples.some(item=>suggestionKey(item.text)===suggestionKey(text))) return word;
  return withWordExamples(word,[...examples,{text:sentence(text),translation:""}]);
}

export function toggleSuggestion(word:Word,kind:SuggestionRequest["kind"],text:string,native:SuggestionRequest["native"],original:Word):Word {
  const key=suggestionKey(text);
  if (kind==="translation") {
    const current=translationsOf(word);
    const matches=(item:{text:string})=>suggestionKey(item.text)===key;
    const language=word.translationDetails?.language ?? original.translationDetails?.language;
    if (current.some(matches)) {
      const remaining=current.filter(item=>!matches(item));
      return setWordTranslation(word,remaining.length ? {language:language ?? "auto",variants:remaining} : undefined);
    }
    const restored=translationsOf(original).find(matches);
    if (restored && current.length<Math.max(maxWordTranslations,translationsOf(original).length)) {
      return setWordTranslation(word,{language:language ?? "auto",variants:[...current,restored]});
    }
  } else if (kind==="example") {
    const current=examplesOf(word);
    const matches=(item:{text:string})=>suggestionKey(item.text)===key;
    if (current.some(matches)) return withWordExamples(word,current.filter(item=>!matches(item)));
    const restored=examplesOf(original).find(matches);
    if (restored && current.length<Math.max(maxWordExamples,examplesOf(original).length)) return withWordExamples(word,[...current,restored]);
  }
  return addSuggestion(word,kind,text,native);
}

export function collectPhraseSuggestions(rows:{text:string;translation:string;pinyin:string}[],language:string,term:string):SuggestionResponse {
  const items:string[]=[];
  const details=new Map<string,z.infer<typeof phraseDetailsSchema>>();
  const normalizedTerm=term.normalize("NFKC");
  for (const {text,translation,pinyin} of rows) {
    const key=suggestionKey(text);
    if (!key || key===suggestionKey(term) || details.has(key) || text.length>240 ||
      !isStudyPhrase(text,language) || (language==="中文" && !text.normalize("NFKC").includes(normalizedTerm))) continue;
    const metadata=phraseDetailsSchema.safeParse({
      translation:/\p{Script=Cyrillic}/u.test(translation) ? translation : "",
      pinyin:language==="中文" && /^[\p{Script=Latin}\p{M}\s'’·-]+$/u.test(pinyin) ? pinyin : "",
    });
    if (!metadata.success) continue;
    items.push(text.trim());
    details.set(key,metadata.data);
    if (items.length===6) break;
  }
  return {items,phraseDetails:Object.fromEntries(details)};
}
