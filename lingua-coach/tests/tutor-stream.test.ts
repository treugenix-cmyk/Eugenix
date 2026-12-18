import { afterEach, describe, expect, it, vi } from "vitest";
import { streamEvaluation } from "../lib/ai-service";
import { demoEvaluate } from "../lib/demo";
import { defaults } from "../lib/schema";
import { makeRequest } from "../lib/session";
import { handleTutor } from "../lib/tutor-server";
import { speechPhrases, streamedQuestion, streamedReply } from "../lib/tutor-stream";
import { seedWords } from "../lib/vocabulary";

afterEach(()=>vi.unstubAllGlobals());

describe("streamed tutor replies",()=>{
  const input=makeRequest({...defaults,mode:"ai"},"Личный опыт",seedWords.slice(0,1),[],0,"I kept trying.");
  it("decodes incomplete JSON without showing escape fragments or metadata",()=>{
    expect(streamedReply('{"reply":"Hi \\u00')).toBe("Hi ");
    expect(streamedReply('{"reply":"Hi \\u00e9","wordAnalysis":[]}')).toBe("Hi é");
    expect(streamedQuestion('{"reply":"","wordAnalysis":[{"word":"yes ]"}],"nextQuestion":"Tell me')).toEqual({analysis:[{word:"yes ]"}],question:"Tell me"});
  });
  it("buffers sentences in chronological order and respects abbreviations",()=>{
    const first=speechPhrases("I saw Dr. Smith. Then he", "en");
    expect(first.phrases).toEqual(["I saw Dr. Smith."]);
    expect(speechPhrases(first.rest+" answered.", "en",true)).toEqual({phrases:["Then he answered."],rest:""});
  });
  it("emits the spoken text before final validated learning data",async()=>{
    const evaluation={...demoEvaluate(input),reply:"Good start. Keep going.",nextQuestion:"What made it difficult?"};
    const {reply,wordAnalysis,nextQuestion,...metadata}=evaluation;
    let upstream!:ReadableStreamDefaultController<Uint8Array>;
    const source=new ReadableStream<Uint8Array>({start(controller){upstream=controller;}});
    const frame=(delta:string,finish:string|null=null)=>upstream.enqueue(new TextEncoder().encode(
      "data: "+JSON.stringify({choices:[{delta:{content:delta},finish_reason:finish}]})+"\n\n"));
    const fetch=vi.fn().mockResolvedValue(new Response(source,{headers:{"Content-Type":"text/event-stream"}}));
    vi.stubGlobal("fetch",fetch);
    const response=await handleTutor(new Request("http://localhost/api/tutor",{
      method:"POST",headers:{Accept:"application/x-ndjson","Content-Type":"application/json"},body:JSON.stringify(input),
    }),{OPENAI_API_KEY:"test-key"});
    const reader=response.body!.pipeThrough(new TextDecoderStream()).getReader();
    frame('{"reply":"Good start.');
    expect(JSON.parse((await reader.read()).value!)).toEqual({delta:"Good start."});
    const document=JSON.stringify({reply,wordAnalysis,nextQuestion,...metadata});
    frame(document.slice('{"reply":"Good start.'.length));
    frame("","stop");
    upstream.close();
    const delta=JSON.parse((await reader.read()).value!);
    expect(delta).toEqual({delta:" Keep going.\n\nWhat made it difficult?"});
    expect(JSON.parse((await reader.read()).value!).evaluation).toMatchObject({reply,nextQuestion,allWordsUsed:false});
    expect((await reader.read()).done).toBe(true);
    expect(JSON.parse(fetch.mock.calls[0][1].body).stream).toBe(true);
  });
  it("preserves the received delta when the network stream ends without evaluation",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response('{"delta":"Partial text"}\n')));
    const parts:string[]=[];
    await expect(streamEvaluation(input,text=>parts.push(text),new AbortController().signal)).rejects.toThrow("Ответ не завершён");
    expect(parts).toEqual(["Partial text"]);
  });
});
