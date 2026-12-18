import { describe, expect, it } from "vitest";
import { addSuggestion, examplesOf, toggleSuggestion, translationsOf } from "../lib/dictionary-suggestions";
import { seedWords } from "../lib/vocabulary";

describe("dictionary suggestions",()=>{
  it("appends to a legacy translation and rejects duplicates",()=>{
    const word={...seedWords[0],translation:"испытание"};
    const updated=addSuggestion(word,"translation","вызов","Русский");
    expect(translationsOf(updated).map(item=>item.text)).toEqual(["испытание","вызов"]);
    expect(addSuggestion(updated,"translation","ВЫЗОВ","Русский")).toBe(updated);
  });

  it("keeps existing examples and translations, adds punctuation and rejects duplicates",()=>{
    const word={...seedWords[0],examples:[{text:"I faced a challenge.",translation:"Я столкнулся с трудностью."}]};
    const updated=addSuggestion(word,"example","It was a challenge","Русский");
    expect(examplesOf(updated)).toEqual([...word.examples,{text:"It was a challenge.",translation:""}]);
    expect(addSuggestion(updated,"example","It was a challenge.","Русский")).toBe(updated);
  });

  it("removes and restores individual legacy items, preserving their data",()=>{
    const word={...seedWords[0],examples:[{text:"I faced a challenge.",translation:"Перевод"}]};
    const withoutTranslation=toggleSuggestion(word,"translation",word.translation,"Русский",word);
    expect(translationsOf(withoutTranslation)).toEqual([]);
    const restored=toggleSuggestion(withoutTranslation,"translation",word.translation,"Русский",word);
    expect(translationsOf(restored)).toEqual(translationsOf(word));
    const withoutExample=toggleSuggestion(restored,"example","I faced a challenge","Русский",word);
    expect(examplesOf(withoutExample)).toEqual([]);
    expect(examplesOf(toggleSuggestion(withoutExample,"example","I faced a challenge","Русский",word))).toEqual(word.examples);
  });

});
