import { evaluationSchema, questionSchema, type Evaluation, type Question, type TutorRequest } from "./schema";
import { conversationalLanguage, demoContinuation, demoEvaluate, demoQuestion, demoWordAnalysis } from "./demo";
import { recordAnswer, type Store } from "./session";

async function requestTutor(input: TutorRequest, signal?:AbortSignal) {
  const response = await fetch("/api/tutor", {
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input),
    signal:signal ? AbortSignal.any([signal,AbortSignal.timeout(35_000)]) : AbortSignal.timeout(35_000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? "Сервис временно недоступен. Попробуйте ещё раз.");
  }
  return response.json();
}

export async function streamEvaluation(input:TutorRequest,onDelta:(text:string)=>void,signal:AbortSignal):Promise<Evaluation> {
  if (input.settings.mode==="demo") return demoEvaluate(input);
  const response=await fetch("/api/tutor",{
    method:"POST",headers:{"Content-Type":"application/json",Accept:"application/x-ndjson"},
    body:JSON.stringify(input),signal:AbortSignal.any([signal,AbortSignal.timeout(35_000)]),
  });
  if (!response.ok) {
    const body=await response.json().catch(()=>null);
    throw new Error(body?.error ?? "Не удалось получить ответ тьютора.");
  }
  if (!response.body) throw new Error("Поток ответа недоступен.");
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer="";
  try {
    while (true) {
      const {value,done}=await reader.read();
      if (done) throw new Error("Ответ не завершён. Попробуйте ещё раз.");
      buffer+=value;
      const lines=buffer.split("\n");
      buffer=lines.pop() ?? "";
      for (const line of lines) {
        if (!line) continue;
        const event=JSON.parse(line);
        if (typeof event.error==="string") throw new Error(event.error);
        if (event.evaluation) return evaluationSchema.parse(event.evaluation);
        if (typeof event.delta==="string") onDelta(event.delta);
      }
    }
  } finally {
    void reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

export function feedbackInTarget(feedback:Evaluation,target:TutorRequest["settings"]["target"]) {
  const valid=(text:string)=>conversationalLanguage(text,target);
  return {...feedback,correctedAnswer:valid(feedback.correctedAnswer) ? feedback.correctedAnswer : "",
    nativeSpeakerVersion:valid(feedback.nativeSpeakerVersion) ? feedback.nativeSpeakerVersion : ""};
}

export const AIService = {
  async checkWords(input:TutorRequest,signal?:AbortSignal):Promise<Evaluation["wordAnalysis"]> {
    if (!input.words.length) return [];
    if (input.settings.mode==="demo") return demoWordAnalysis(input);
    const result=await requestTutor({...input,purpose:"vocabulary"},signal);
    return evaluationSchema.shape.wordAnalysis.parse(result.wordAnalysis);
  },
  async continueConversation(input:TutorRequest,onDelta:(text:string)=>void,signal:AbortSignal):Promise<string> {
    if (input.settings.mode==="demo") return demoContinuation(input);
    const reply=(await streamEvaluation({...input,purpose:"conversation"},()=>{},signal)).reply.trim();
    const text=conversationalLanguage(reply,input.settings.target) ? reply : demoContinuation(input);
    onDelta(text);
    return text;
  },
  async feedback(input:TutorRequest,signal?:AbortSignal):Promise<Evaluation> {
    const feedback=await AIService.evaluate({...input,words:[],purpose:"feedback"},signal);
    return feedbackInTarget(feedback,input.settings.target);
  },
  async question(input: TutorRequest,signal?:AbortSignal): Promise<Question> {
    if (input.settings.mode==="demo") return demoQuestion(input);
    const question=questionSchema.parse(await requestTutor(input,signal));
    return conversationalLanguage(question.question,input.settings.target) ? question : {...demoQuestion(input),generatedWords:question.generatedWords};
  },
  async evaluate(input: TutorRequest,signal?:AbortSignal): Promise<Evaluation> {
    return input.settings.mode === "demo" ? demoEvaluate(input) : evaluationSchema.parse(await requestTutor(input,signal));
  },
};

export async function submitAnswer(input: TutorRequest & {answer:string}, commit:(update:(store:Store)=>Store)=>void) {
  const evaluation = await AIService.evaluate(input);
  commit(store => recordAnswer(store,input.answer,evaluation));
}
