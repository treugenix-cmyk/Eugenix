import {translationsOf,suggestionKey} from "./dictionary-suggestions";
import type {EnglishLexicalSuggestion,Word} from "./schema";

export type EnglishDialect="en-GB"|"en-US";

export function lexicalInput(word:Word,dialect:EnglishDialect) {
  return {term:word.term,meaning:translationsOf(word).map(item=>item.text).join(", ").slice(0,2600),dialect};
}

export function lexicalKey(word:Word,dialect:EnglishDialect) {
  return JSON.stringify(lexicalInput(word,dialect));
}

export function lexicalOf(word:Word,dialect:EnglishDialect) {
  return word.englishLexical?.key===lexicalKey(word,dialect) ? word.englishLexical : undefined;
}

export function uniqueSynonyms(term:string,values:string[]) {
  const seen=new Set([suggestionKey(term)]);
  return values.flatMap(value=>{
    const text=value.trim();
    const key=suggestionKey(text);
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [text];
  });
}

export function storeLexical(word:Word,key:string,answer:EnglishLexicalSuggestion,dialect:EnglishDialect) {
  if (word.language!=="English" || lexicalKey(word,dialect)!==key) return word;
  return {...word,englishLexical:{key,ipa:answer.ipa,synonyms:uniqueSynonyms(word.term,answer.synonyms)}};
}

export function toggleSynonym(word:Word,value:string) {
  const key=suggestionKey(value);
  const saved=word.savedSynonyms ?? [];
  return {...word,savedSynonyms:saved.some(item=>suggestionKey(item)===key)
    ? saved.filter(item=>suggestionKey(item)!==key) : uniqueSynonyms(word.term,[...saved,value])};
}
