import { afterEach, describe, expect, it, vi } from "vitest";
import { handleVoice } from "../lib/voice-server";
import { pcmToWave, VoiceService } from "../lib/voice-service";

const apiUrl="http://localhost/api/voice";
const wave=()=>pcmToWave([new Float32Array([0,0.25,-0.5])],3);
const jsonRequest=(body:object)=>new Request(apiUrl,{method:"POST",body:JSON.stringify(body)});
const cloudResult=(value:object)=>Response.json({
  choices:[{message:{role:"assistant",content:JSON.stringify(value)},finish_reason:"stop"}],
});
afterEach(()=>vi.unstubAllGlobals());

describe("голос",()=>{
  it("упаковывает PCM как моно WAV с частотой 16 кГц",async()=>{
    const blob=wave();
    const bytes=await blob.arrayBuffer();
    const view=new DataView(bytes);
    expect(new TextDecoder().decode(bytes.slice(0,12))).toMatch(/^RIFF....WAVE$/s);
    expect(view.getUint16(22,true)).toBe(1);
    expect(view.getUint32(24,true)).toBe(16000);
    expect(view.getUint32(40,true)).toBe(6);
    expect(view.getInt16(48,true)).toBe(-16384);
  });

  it.each(["","?language=nl","?language=uk"])("передаёт язык распознавания или оставляет его автоматическим (%s)",async(query)=>{
    const provider=vi.fn(async (url:string,options?:RequestInit)=>{
      if (url==="data:,") return new Response();
      expect(url).toContain("/audio/transcriptions");
      const form=options?.body as FormData;
      expect(form.get("language")).toBe(query ? query.slice(-2) : null);
      expect(String(form.get("prompt"))).toContain("punctuation");
      expect((form.get("file") as File).name).toBe("speech.wav");
      return Response.json({text:"Bonjour, comment ça va ?"});
    });
    vi.stubGlobal("fetch",provider);
    const response=await handleVoice(new Request(apiUrl+query,{method:"POST",body:wave()}),"test");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({text:"Bonjour, comment ça va ?"});
    expect(provider.mock.calls.filter(([url])=>url.includes("/audio/transcriptions"))).toHaveLength(1);
  });

  it("выявляет язык текста и возвращает перевод с выбранным кодом",async()=>{
    const provider=vi.fn().mockResolvedValueOnce(cloudResult({language:"nl"})).mockResolvedValueOnce(cloudResult({text:"Guten Morgen!"}));
    vi.stubGlobal("fetch",provider);
    expect(await (await handleVoice(jsonRequest({action:"detect",text:"Goedemorgen!"}),"test")).json()).toEqual({language:"nl"});
    expect(await (await handleVoice(jsonRequest({action:"translate",text:"Goedemorgen!",language:"de"}),"test")).json()).toEqual({language:"de",text:"Guten Morgen!"});
  });

  it("генерирует китайское предложение и русский перевод с учётом пользовательского значения",async()=>{
    const request={action:"hanzi-example",word:"休息",meaning:"отдыхать, передышка",previous:["我们去休息。"]};
    const pair={text:"我想休息一下。",translation:"Я хочу немного отдохнуть."};
    const provider=vi.fn(async (_url:string,options?:RequestInit)=>{
      const payload=JSON.parse(String(options?.body));
      expect(JSON.parse(payload.messages[1].content)).toEqual(request);
      return cloudResult(pair);
    });
    vi.stubGlobal("fetch",provider);
    const response=await handleVoice(jsonRequest(request),"test");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(pair);
  });

  it.each(["我们去休息。","我们去散步。"])("отклоняет повтор или предложение без нужного слова",async(text)=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(cloudResult({text,translation:"Перевод."})));
    const response=await handleVoice(jsonRequest({action:"hanzi-example",word:"休息",meaning:"отдыхать",previous:["我们去休息。"]}),"test");
    expect(response.status).toBe(502);
  });

  it.each(["onyx","alloy","coral","echo","shimmer"])("озвучивает текст голосом %s без раскрытия ключа",async(voice)=>{
    vi.stubGlobal("fetch",vi.fn(async (url:string,options?:RequestInit)=>{
      expect(url).toContain("/audio/speech");
      expect(JSON.parse(String(options?.body))).toMatchObject({voice,input:"Добрий день!",response_format:"mp3"});
      return new Response(new Uint8Array([1,2,3]),{headers:{"Content-Type":"audio/mpeg"}});
    }));
    const response=await handleVoice(jsonRequest({action:"speak",voice,text:"Добрий день!",language:"uk"}),"test");
    expect(response.headers.get("Content-Type")).toBe("audio/mpeg");
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([1,2,3]);
  });

  it("проверяет аудиоформат и сообщает об отсутствии ключа",async()=>{
    const provider=vi.fn();
    vi.stubGlobal("fetch",provider);
    const badAudio = new Request(apiUrl,{method:"POST",headers:{"Content-Type":"audio/wav"},body:"a".repeat(50)});
    expect((await handleVoice(badAudio,"test")).status).toBe(400);
    expect((await handleVoice(jsonRequest({action:"detect",text:"Hello"}))).status).toBe(503);
    expect(provider).not.toHaveBeenCalled();
  });

  it("возвращает клиенту понятное сообщение об ошибке распознавания",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({error:"Квота OpenAI исчерпана."},{status:429})));
    await expect(new VoiceService().transcribeAudio(wave())).rejects.toThrow("Квота OpenAI исчерпана.");
  });
});
