import { afterEach, describe, expect, it, vi } from "vitest";
import { wordSchema, type DictionaryTranslation, type Word } from "../lib/schema";
import { applyWordTranslation } from "../lib/vocabulary";
import { handleVoice } from "../lib/voice-server";
import { VoiceService } from "../lib/voice-service";

const url="http://localhost/api/voice";
const variants=[
  {text:"возможность",kind:"translation"},
  {text:"шанс",kind:"translation"},
  {text:"удобный случай",kind:"translation"},
  {text:"подходящая ситуация для действия",kind:"explanation"},
] satisfies DictionaryTranslation["variants"];

const request=(text:string,source:"English"|"Русский")=>new Request(url,{
  method:"POST",body:JSON.stringify({action:"dictionary-translate",text,source}),
});
const completion=(items:unknown)=>Response.json({
  choices:[{message:{role:"assistant",content:JSON.stringify({variants:items})},finish_reason:"stop"}],
});

afterEach(()=>vi.unstubAllGlobals());

describe("подбор перевода в словаре",()=>{
  it("возвращает от четырёх русских вариантов в исходном порядке и отмечает пояснения",async()=>{
    const provider=vi.fn(async (_url:unknown,options?:RequestInit)=>{
      const payload=JSON.parse(String(options?.body));
      expect(payload.messages[0].content).toContain("as a whole");
      expect(JSON.parse(payload.messages[1].content)).toEqual({term:"take into account"});
      return completion([...variants,{text:"  ШАНС! ",kind:"translation"}]);
    });
    vi.stubGlobal("fetch",provider);
    const response=await handleVoice(request("take into account","English"),"test-key");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({language:"ru",variants});
    expect(provider).toHaveBeenCalledOnce();
  });

  it("возвращает ровно один английский эквивалент для русского слова",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(completion([{text:"chance",kind:"translation"}])));
    const response=await handleVoice(request("шанс","Русский"),"test-key");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({language:"en",variants:[{text:"chance",kind:"translation"}]});
  });

  it("повторяет запрос один раз, если после удаления дубликатов вариантов меньше четырёх",async()=>{
    const provider=vi.fn().mockResolvedValueOnce(completion([...variants.slice(0,3),{text:"Шанс!",kind:"translation"}]))
      .mockResolvedValueOnce(completion(variants));
    vi.stubGlobal("fetch",provider);
    expect((await handleVoice(request("opportunity","English"),"test-key")).status).toBe(200);
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it("сохраняет прежний перевод и не допускает перезаписи устаревшей карточки",async()=>{
    const word:Word={id:"1",term:"opportunity",language:"English",example:"An opportunity.",translation:"старый перевод"};
    const words=[word];
    const provider=vi.fn().mockImplementation(async()=>completion(variants.slice(0,2)));
    vi.stubGlobal("fetch",vi.fn(async (path:string)=>path==="/api/voice"
      ? handleVoice(request(word.term,"English"),"test-key") : provider()));
    await expect(new VoiceService().translateWord(word.term,"English")).rejects.toThrow("Не удалось подобрать подходящие варианты");
    expect(provider).toHaveBeenCalledTimes(2);
    expect(words[0].translation).toBe("старый перевод");
    const newWords=applyWordTranslation(words,word,{language:"ru",variants});
    expect(wordSchema.parse(JSON.parse(JSON.stringify(newWords[0])))).toMatchObject({
      id:"1",example:"An opportunity.",translation:"возможность",translationDetails:{language:"ru",variants},
    });
    expect(applyWordTranslation(newWords,word,{language:"en",variants})).toBe(newWords);
  });
});
