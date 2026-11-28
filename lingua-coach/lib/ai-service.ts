import { evaluationSchema, questionSchema, type Evaluation, type Question, type TutorRequest } from "./schema";
import { demoEvaluate, demoQuestion } from "./demo";
import { recordAnswer, type Store } from "./session";

async function requestTutor(input: TutorRequest) {
  const response = await fetch("/api/tutor", {
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input),
    signal:AbortSignal.timeout(35_000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? "Сервис временно недоступен. Попробуйте ещё раз.");
  }
  return response.json();
}

export const AIService = {
  async question(input: TutorRequest): Promise<Question> {
    return input.settings.mode === "demo" ? demoQuestion(input) : questionSchema.parse(await requestTutor(input));
  },
  async evaluate(input: TutorRequest): Promise<Evaluation> {
    return input.settings.mode === "demo" ? demoEvaluate(input) : evaluationSchema.parse(await requestTutor(input));
  },
};

export async function submitAnswer(input: TutorRequest & {answer:string}, commit:(update:(store:Store)=>Store)=>void) {
  const evaluation = await AIService.evaluate(input);
  commit(store => recordAnswer(store,input.answer,evaluation));
}
