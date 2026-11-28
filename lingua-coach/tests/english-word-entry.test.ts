import { afterEach, describe, expect, it, vi } from "vitest";
import type { Word } from "../lib/schema";
import { initialStore } from "../lib/session";
import { StorageService } from "../lib/storage";
import { withWordExamples } from "../lib/vocabulary";
import { handleVoice } from "../lib/voice-server";
import { VoiceService } from "../lib/voice-service";

const suggestion={
  translation:"обратиться за поддержкой",
  examples:[
    {text:"She reached out for help.",translation:"Она обратилась за помощью."},
    {text:"I reach out for help when I get stuck.",translation:"Я обращаюсь за помощью, когда не могу справиться."},
  ],
};
const word:Word={id:"test-entry",term:"reach out for help",translation:suggestion.translation,language:"English",example:""};
const request=()=>new Request("http://localhost/api/voice",{
  method:"POST",body:JSON.stringify({action:"dictionary-entry",text:word.term}),
});
const completion=(data:unknown)=>Response.json({
  choices:[{message:{role:"assistant",content:JSON.stringify(data)},finish_reason:"stop"}],
});

afterEach(()=>vi.unstubAllGlobals());

describe("английское слово с примерами",()=>{
  it("заполняет перевод и двуязычные примеры в одном запросе",async()=>{
    const provider=vi.fn(async (_url:unknown,options?:RequestInit)=>{
      const body=JSON.parse(String(options?.body));
      expect(JSON.parse(body.messages[1].content)).toEqual({term:word.term});
      expect(body.messages[0].content).toContain("grammatical inflection");
      expect(body.response_format).toMatchObject({type:"json_schema",json_schema:{strict:true}});
      return completion(suggestion);
    });
    vi.stubGlobal("fetch",vi.fn(async (path:string,options?:RequestInit)=>{
      if (path!=="/api/voice") return provider(path,options);
      expect(JSON.parse(String(options?.body))).toEqual({action:"dictionary-entry",text:word.term});
      return handleVoice(request(),"test-key");
    }));
    expect(await new VoiceService().suggestEnglishEntry(word.term)).toEqual(suggestion);
    expect(provider).toHaveBeenCalledOnce();
  });

  it.each([
    {...suggestion,examples:suggestion.examples.slice(0,1)},
    {...suggestion,examples:[suggestion.examples[0],{...suggestion.examples[1],translation:" "}]},
    {...suggestion,translation:" "},
  ])("отклоняет неполный ответ модели без повторного запроса",async(result)=>{
    const provider=vi.fn().mockResolvedValue(completion(result));
    vi.stubGlobal("fetch",provider);
    const response=await handleVoice(request(),"test-key");
    expect(response.status).toBe(502);
    expect((await response.json()).error).toContain("подобрать перевод и примеры");
    expect(provider).toHaveBeenCalledOnce();
  });

  it("передаёт понятную ошибку OpenAI",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({error:"Сервис недоступен."},{status:502})));
    await expect(new VoiceService().suggestEnglishEntry(word.term)).rejects.toThrow("Сервис недоступен.");
  });

  it("сохраняет отредактированные примеры и не меняет старые карточки",()=>{
    const storage=new Map<string,string>();
    vi.stubGlobal("localStorage",{getItem:(key:string)=>storage.get(key),setItem:(key:string,value:string)=>storage.set(key,value)});
    const first={text:" We reached out for help. ",translation:" Мы обратились за помощью. "};
    const added=withWordExamples(word,[first,suggestion.examples[1],{text:" ",translation:" "}]);
    const store=initialStore(), legacy=store.vocabulary[0];
    expect(StorageService.save({...store,vocabulary:[...store.vocabulary,added]})).toBe(true);
    const restored=StorageService.load();
    expect(restored.vocabulary[0]).toEqual(legacy);
    expect(restored.vocabulary.at(-1)).toMatchObject({example:first.text.trim(),examples:[
      {text:first.text.trim(),translation:first.translation.trim()},suggestion.examples[1],
    ]});
    expect(()=>withWordExamples(word,[{text:"",translation:"Только перевод"}])).toThrow(/английское предложение/);
  });
});
