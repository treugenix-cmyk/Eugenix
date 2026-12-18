import { utils, write } from "@e965/xlsx";
import { describe, expect, it } from "vitest";
import { defaults, wordSchema, type Word } from "../lib/schema";
import { prepareSession } from "../lib/session";
import { importWords, previewImport, readTextImport, readVocabularyFile } from "../lib/vocabulary-import";

const existing:Word={id:"existing",term:"Opportunity",translation:"шанс",example:"An opportunity arose.",language:"English"};

describe("импорт словаря",()=>{
  it("вставляет слова, выражения и переводы, сохраняя существующие записи",()=>{
    const rows=previewImport(readTextImport("  OPPORTUNITY — возможность\n   \n take   into account — принимать — во внимание\n eventually\n eventually "),[existing],"English");
    expect(rows.map(({line,status})=>[line,status])).toEqual([[1,"duplicate"],[3,"new"],[4,"new"],[5,"duplicate"]]);
    const words=importWords(rows,"English");
    expect(words.map(({term,translation})=>[term,translation])).toEqual([["take into account","принимать — во внимание"],["eventually",""]]);
    expect(existing).toMatchObject({id:"existing",translation:"шанс",example:"An opportunity arose."});
    expect(previewImport(readTextImport("opportunity"),[existing],"Français")[0].status).toBe("new");
    expect(prepareSession({...defaults,words:2},words,{},()=>0).words).toHaveLength(2);
  });

  it("читает две вставленные колонки с заголовками и сохраняет пустые переводы",()=>{
    const rows=previewImport(readTextImport("Слово\tПеревод\r\nword\tслово\r\ntake a break\t"),[],"English");
    expect(rows.map(({term,translation})=>[term,translation])).toEqual([["word","слово"],["take a break",""]]);
    expect(previewImport(readTextImport("word"),[],"English")[0].term).toBe("word");
  });

  it.each([",",";"])("читает CSV с BOM, разделителем %s, кавычками и переносами",async(separator)=>{
    const data=`\uFEFFword${separator}translation\r\n"turn up"${separator}"прийти,\r\n""появиться"""\r\n"empty"${separator}\r\n"broken`;
    const rows=previewImport(await readVocabularyFile(new File([data],"words.CSV")),[],"English");
    expect(rows.map(({line,status})=>[line,status])).toEqual([[2,"new"],[4,"new"],[5,"error"]]);
    expect(rows[0].translation).toBe('прийти,\n"появиться"');
    expect(rows[1].translation).toBe("");
    expect(rows[2].error).toContain("кавычки");
  });

  it("читает JSON, сообщает об ошибочных элементах и отличает их от дубликатов",async()=>{
    const data=[{word:"take care",translation:"заботиться"},{word:"later"},{word:"LATER"},null,{word:"bad",translation:42}];
    const rows=previewImport(await readVocabularyFile(new File([JSON.stringify(data)],"words.json")),[],"English");
    expect(rows.map(({status})=>status)).toEqual(["new","new","duplicate","error","error"]);
    expect(rows[1].translation).toBe("");
    expect(()=>readTextImport("{word:","json")).toThrow(/Некорректный JSON/);
    expect(()=>readTextImport('{"word":"hello"}',"json")).toThrow(/массив/);
  });

  it.each(["xls","xlsx"] as const)("читает настоящую книгу %s с заголовками и без них",async(extension)=>{
    const book=utils.book_new();
    utils.book_append_sheet(book,utils.aoa_to_sheet([["Слово","Перевод"],["wandern","ходить в поход"],["Pause machen",""]]),"Лист 1");
    utils.book_append_sheet(book,utils.aoa_to_sheet([["WANDERN","дубликат"],["unterwegs","в пути"]]),"Лист 2");
    const bytes=write(book,{type:"array",bookType:extension==="xls" ? "biff8" : "xlsx"}) as ArrayBuffer;
    const rows=previewImport(await readVocabularyFile(new File([bytes],`words.${extension}`)),[],"Deutsch");
    expect(rows.map(({sheet,line,status})=>[sheet,line,status])).toEqual([
      ["Лист 1",2,"new"],["Лист 1",3,"new"],["Лист 2",1,"duplicate"],["Лист 2",2,"new"],
    ]);
    expect(importWords(rows,"Deutsch").map(({term,translation})=>[term,translation])).toEqual([
      ["wandern","ходить в поход"],["Pause machen",""],["unterwegs","в пути"],
    ]);
  });

  it("сохраняет импорт TXT и отклоняет файл с подставленным расширением Excel",async()=>{
    const txt=await readVocabularyFile(new File(["hello — привет"],"words.txt"));
    expect(previewImport(txt,[],"English")[0]).toMatchObject({term:"hello",translation:"привет"});
    await expect(readVocabularyFile(new File(["hello,привет"],"fake.xls"))).rejects.toThrow(/не похож/);
  });

  it("imports several translations and complete examples from mixed separators",()=>{
    const rows=previewImport(readTextImport([
      "well-known; известный, известный, знаменитый; Dr. Smith used 3.14 in the example. This is a second sentence. This is a second sentence.",
      "eventually — в конце, со временем; Eventually, it worked. We kept trying.",
      "check-in - регистрация; We completed check-in.",
      "take into account–учитывать",
      ";ошибка;No word.",
    ].join("\n")),[],"English");
    expect(rows.map(row=>row.status)).toEqual(["new","new","new","new","error"]);
    expect(rows[0].translations).toEqual(["известный","знаменитый"]);
    expect(rows[0].examples).toEqual(["Dr. Smith used 3.14 in the example.","This is a second sentence."]);
    expect(rows[2].term).toBe("check-in");
    expect(rows[3].examples).toEqual([]);
    const [word]=importWords(rows,"English","Русский");
    expect(word.translationDetails?.language).toBe("ru");
    expect(word.examples?.map(item=>item.text)).toEqual(rows[0].examples);
  });

  it("preserves more than ten translations and three examples in validated storage",()=>{
    const translations=Array.from({length:15},(_,index)=>`translation ${index}`);
    const examples=Array.from({length:8},(_,index)=>`This is example ${index}.`);
    const rows=previewImport(readTextImport(JSON.stringify([{word:"example",translations,examples}]),"json"),[],"English");
    const [word]=importWords(rows,"English","Français");
    expect(wordSchema.parse(word).translationDetails).toMatchObject({language:"fr",variants:translations.map(text=>({text,kind:"translation"}))});
    expect(wordSchema.parse(word).examples?.map(item=>item.text)).toEqual(examples);
  });

});
