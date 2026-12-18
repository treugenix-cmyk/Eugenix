import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../app/api/tutor/route";
import { demoEvaluate, demoQuestion, matchWord } from "../lib/demo";
import { submitAnswer } from "../lib/ai-service";
import { defaults, topics } from "../lib/schema";
import { advanceTask, finish, initialStore, makeRequest, nextWords, planConversationTurn, prepareSession, recordAnswer, skipTask, type Store } from "../lib/session";
import { StorageService } from "../lib/storage";
import { importWords, previewImport, readTextImport } from "../lib/vocabulary-import";
import { chooseWords, emptyStats, seedWords } from "../lib/vocabulary";

const first = "Learning English was a big challenge for me, but I managed to overcome my fear of speaking.";
const last = "Eventually, regular conversations helped me become more confident.";
function feedback(store:Store, answer:string) {
  const session=store.session!;
  return demoEvaluate(makeRequest(session.settings,session.topic,session.targets.filter(target=>target.status!=="correct").map(target=>target.word),session.messages,0,answer));
}
function respond(store:Store,answer:string) {
  return recordAnswer(store,answer,feedback(store,answer));
}
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});

describe("непрерывный разговор",()=>{
  const turn=(store:Store,answer:string)=>planConversationTurn(store,answer,feedback(store,answer).wordAnalysis);
  it("сохраняет накопленный прогресс и заменяет набор на той же теме",()=>{
    const initial=initialStore();
    const empty=turn(initial,"I like learning English.");
    expect(empty.session?.targets.map(item=>item.status)).toEqual(["missing","missing","missing"]);
    const one=turn(empty,"English was a real challenge.");
    expect(one.session?.targets.map(item=>item.status)).toEqual(["correct","missing","missing"]);
    const two=turn(one,first);
    expect(two.session?.targets.map(item=>item.status)).toEqual(["correct","correct","missing"]);
    const next=turn(two,"Eventually I have visited my friend yesterday.");
    expect(next.session).toMatchObject({id:initial.session!.id,topic:initial.session!.topic,phase:"answer",completed:1});
    expect(next.session?.targets.every(item=>item.status==="pending")).toBe(true);
    expect(next.session?.targets.some(item=>initial.session!.targets.some(old=>old.word.id===item.word.id))).toBe(false);
    expect(next.session?.messages.at(-1)).toEqual({role:"learner",text:"Eventually I have visited my friend yesterday."});
    expect(next.errors).toEqual({});
    const again=turn(next,`I used ${next.session!.targets.map(item=>item.word.term).join(" and ")} in my daily life.`);
    expect(again.session?.completed).toBe(2);
  });
  it("не блокирует диалог при маленьком или пустом словаре",()=>{
    const initial=initialStore();
    for (const vocabulary of [initial.vocabulary.slice(0,1),[]]) {
      const store=turn({...initial,vocabulary},first+" Eventually I felt better.");
      expect(store.session).toMatchObject({phase:"answer",completed:1});
      expect(store.session?.targets).toHaveLength(vocabulary.length);
    }
  });
});

describe("словарь и проверка слов",()=>{
  const parseImport=(text:string,existing:Store["vocabulary"],language:Store["settings"]["target"],csv=false)=>
    importWords(previewImport(readTextImport(text,csv?"csv":"txt"),existing,language),language);
  it("импортирует выражения, перевод и кавычки в CSV, удаляет пустые и дубли",()=>{
    expect(parseImport(" Overcome \n\n keep in touch — поддерживать связь\n KEEP IN TOUCH \n on purpose ",seedWords,"English").map(word=>[word.term,word.translation])).toEqual([["keep in touch","поддерживать связь"],["on purpose",""]]);
    expect(parseImport('\uFEFFword;translation;example\r\n"make sense";"иметь смысл; быть понятным";"Does it ""make sense""?"',[],"English",true)[0]).toMatchObject({term:"make sense",translation:"иметь смысл; быть понятным",example:'Does it "make sense"?'});
  });
  it("распознаёт формы и выражения с изменённым порядком, исключает подстроки",()=>{
    for (const form of ["overcome","overcame","overcoming","overcomes"]) expect(matchWord("overcome",`She is ${form}!`)).toBe(form);
    expect(matchWord("take into account","We took the full cost into account.")).toBe("took the full cost into account");
    expect(matchWord("come up with","We came up with a plan.")).toBe("came up with");
    expect(matchWord("challenge","The counterchallenge was tough.")).toBeNull();
    expect(matchWord("overcome","She conquered her fears.")).toBeNull();
  });
  it("отклоняет перечисление и типовое неверное значение",()=>{
    expect(feedback(initialStore(),"challenge, overcome, eventually.").wordAnalysis.every(word=>word.used && !word.correct)).toBe(true);
    expect(feedback(initialStore(),"I overcame to school yesterday.").wordAnalysis[1]).toMatchObject({used:true,correct:false});
  });
  it("даёт минимальные исправления и естественный вариант демонстрационного примера",()=>{
    const result=feedback(initialStore(),"Yesterday I have visited my friend and we discussed about our plans.");
    expect(result.correctedAnswer).toBe("Yesterday I visited my friend and we discussed our plans.");
    expect(result.nativeSpeakerVersion).toBe("I went to see a friend yesterday, and we talked about our plans.");
    expect(result.mistakes.map(item=>item.type)).toEqual(["grammar","prepositions"]);
  });
  it("отдаёт приоритет трудным словам среди ещё не показанных",()=>{
    const [a,b,c]=seedWords;
    expect(chooseWords([a,b,c],{[b.id]:{...emptyStats,failed:4}},2,[a.id],()=>0).map(word=>word.id)).toEqual([b.id,c.id]);
  });
});

describe("сессия",()=>{
  it("выбирает тему и пул по настройкам",()=>{
    expect(prepareSession(defaults,seedWords,{},()=>.99)).toMatchObject({topic:topics.at(-1),words:expect.any(Array)});
    expect(prepareSession({...defaults,topic:"Наука",target:"Deutsch"},seedWords,{},()=>0)).toEqual({topic:"Наука",words:[]});
  });
  it("копит успешные слова, продолжает контекст и увеличивает прогресс один раз",()=>{
    const initial=initialStore();
    const partial=respond(initial,first);
    expect(partial.session?.targets.map(target=>target.status)).toEqual(["correct","correct","missing"]);
    expect(partial.session?.completed).toBe(0);
    expect(partial.session?.messages.at(-1)?.text).toContain("more confident when speaking English");
    const completed=respond(partial,last);
    expect(completed.session).toMatchObject({completed:1,phase:"passed"});
    expect(completed.session?.targets.every(target=>target.status==="correct")).toBe(true);
    expect(completed.stats["seed-0"]).toMatchObject({success:1,failed:0});
    expect(completed.stats["seed-2"]).toMatchObject({success:1,failed:1});
    expect(respond(completed,last)).toBe(completed);
    const words=nextWords(completed);
    expect(words.map(word=>word.term)).toEqual(["confidence","improve","opportunity"]);
    const session=completed.session!;
    const question=demoQuestion(makeRequest(session.settings,session.topic,words,session.messages,1));
    const advanced=advanceTask(completed,words,question);
    expect(advanced.session?.messages.at(-1)?.text).toBe("How has speaking English created new opportunities for you?");
    expect(advanced.session?.messages.slice(0,-1)).toEqual(session.messages);
    expect(advanced.session?.targets.every(target=>target.status==="pending")).toBe(true);
  });
  it("использует поэлементный анализ и допускает языковые ошибки",()=>{
    const store=initialStore();
    const answer="Yesterday I have visited a friend, and eventually I managed to overcome this challenge.";
    const result=recordAnswer(store,answer,{...feedback(store,answer),allWordsUsed:false});
    expect(result.session?.completed).toBe(1);
    expect(result.errors.grammar).toBe(1);
  });
  it("пропускает без начисления успеха, сохраняет историю один раз",()=>{
    const skipped=skipTask(initialStore());
    expect(skipped.session).toMatchObject({completed:0,skipped:1,phase:"next"});
    const finished=finish(skipped);
    expect(finished.history[0]).toMatchObject({completed:0,skipped:1});
    expect(finish(finished)).toBe(finished);
  });
  it("восстанавливает черновик и частично выполненное задание",()=>{
    const values=new Map<string,string>();
    vi.stubGlobal("localStorage",{getItem:(key:string)=>values.get(key),setItem:(key:string,value:string)=>values.set(key,value)});
    const partial={...respond(initialStore(),first),draft:"Eventually,"};
    expect(StorageService.save(partial)).toBe(true);
    expect(StorageService.load()).toEqual(partial);
  });
});

describe("серверный API",()=>{
  const call=(body:unknown)=>POST(new Request("http://localhost/api/tutor",{method:"POST",body:JSON.stringify(body)}));
  it("работает в Demo Mode без ключа и обрабатывает неверный запрос",async()=>{
    vi.stubEnv("OPENAI_API_KEY","");
    expect(await (await GET()).json()).toEqual({available:false});
    const request=makeRequest(defaults,"Личный опыт",seedWords.slice(0,3),[],0,first);
    const response=await call(request);
    expect(response.status).toBe(200);
    expect((await response.json()).wordAnalysis.map((word:{correct:boolean})=>word.correct)).toEqual([true,true,false]);
    expect((await call({action:"evaluate"})).status).toBe(400);
    expect((await call({...request,settings:{...defaults,mode:"ai"}})).status).toBe(503);
  });
  it("запрашивает строгую JSON-схему и отклоняет совпадение внутри другого слова",async()=>{
    vi.stubEnv("OPENAI_API_KEY","test-key");
    const settings={...defaults,mode:"ai" as const};
    const words=seedWords.slice(0,1);
    const valid=makeRequest(settings,"Личный опыт",words,[],0,"The challenge took several months.");
    const evaluation=demoEvaluate(valid);
    const transport=vi.fn(async (_url:unknown, options?:RequestInit)=>{
      const body=JSON.parse(String(options?.body));
      expect(body.response_format).toMatchObject({type:"json_schema",json_schema:{strict:true}});
      return new Response(JSON.stringify({choices:[{message:{role:"assistant",content:JSON.stringify(evaluation)},finish_reason:"stop"}]}),{headers:{"Content-Type":"application/json"}});
    });
    vi.stubGlobal("fetch",transport);
    expect((await call(valid)).status).toBe(200);
    expect((await call({...valid,answer:"The counterchallenge took several months."})).status).toBe(502);
    expect(transport).toHaveBeenCalledTimes(3);
  });
  const aiSettings={...defaults,mode:"ai" as const};
  const partialRequest=makeRequest(aiSettings,"Личный опыт",seedWords.slice(0,3),[],0,first);
  const completion=(data:unknown)=>new Response(JSON.stringify({
    choices:[{message:{role:"assistant",content:JSON.stringify(data)},finish_reason:"stop"}],
  }),{headers:{"Content-Type":"application/json"}});

  it("сохраняет разбор и задаёт вопрос о пропущенном слове без повторного запроса",async()=>{
    vi.stubEnv("OPENAI_API_KEY","test-key");
    const evaluation={...demoEvaluate(partialRequest),nextQuestion:"  "};
    const transport=vi.fn().mockResolvedValue(completion(evaluation));
    vi.stubGlobal("fetch",transport);
    const response=await call(partialRequest);
    expect(response.status).toBe(200);
    const output=await response.json();
    expect(output.wordAnalysis).toEqual(evaluation.wordAnalysis);
    expect(output.nextQuestion).toBe("What else can you tell me about that, using «eventually»?");
    expect(transport).toHaveBeenCalledOnce();
    const partial=recordAnswer(initialStore(),first,output);
    expect(partial.session?.targets.map(item=>item.status)).toEqual(["correct","correct","missing"]);
    expect(partial.session?.completed).toBe(0);
  });

  it("один раз исправляет противоречивый разбор и завершает задание без двойного начисления",async()=>{
    vi.stubEnv("OPENAI_API_KEY","test-key");
    const store={...respond(initialStore(),first),draft:last};
    const request={...partialRequest,words:seedWords.slice(2,3),answer:last};
    const valid={...demoEvaluate(request),allWordsUsed:false,nextQuestion:""};
    const wrong={...valid,wordAnalysis:[{...valid.wordAnalysis[0],matchedForm:"never"}]};
    const transport=vi.fn().mockResolvedValueOnce(completion(wrong)).mockResolvedValueOnce(completion(valid));
    vi.stubGlobal("fetch",transport);
    const response=await call(request);
    expect(response.status).toBe(200);
    expect(transport).toHaveBeenCalledTimes(2);
    const retryBody=JSON.parse(String(transport.mock.calls[1][1].body));
    expect(retryBody.messages[0].content).toContain("Recheck");
    const output=await response.json();
    expect(output.allWordsUsed).toBe(true);
    const completed=recordAnswer(store,last,output);
    expect(completed.session).toMatchObject({completed:1,phase:"passed"});
    expect(completed.stats["seed-0"].success).toBe(1);
    expect(completed.stats["seed-2"]).toMatchObject({success:1,failed:1});
  });

  it("при двух ошибочных разборах сохраняет черновик, зачтённые слова и статистику",async()=>{
    vi.stubEnv("OPENAI_API_KEY","test-key");
    const request={...partialRequest,words:seedWords.slice(2,3),answer:last};
    const invalid={...demoEvaluate(request),wordAnalysis:[]};
    const provider=vi.fn().mockResolvedValueOnce(completion(invalid)).mockResolvedValueOnce(completion(invalid));
    const transport=vi.fn(async (url:string)=>url==="/api/tutor" ? call(request) : provider());
    vi.stubGlobal("fetch",transport);
    const store={...respond(initialStore(),first),draft:last};
    const commit=vi.fn();
    await expect(submitAnswer(request,commit)).rejects.toThrow("Не удалось проверить ответ. Попробуйте ещё раз.");
    expect(provider).toHaveBeenCalledTimes(2);
    expect(commit).not.toHaveBeenCalled();
    expect(store.draft).toBe(last);
    expect(store.session?.targets.map(item=>item.status)).toEqual(["correct","correct","missing"]);
    expect(store.stats["seed-2"]).toMatchObject({success:0,failed:1});
  });

  it.each([
    [401,"invalid_api_key",503,"OpenAI отклонил ключ"],
    [429,"insufficient_quota",429,"Квота OpenAI исчерпана"],
    [429,"rate_limit_exceeded",429,"Временный лимит"],
  ])("объясняет ошибку поставщика %s (%s) без повтора и сырых данных",async(status,code,expected,message)=>{
    vi.stubEnv("OPENAI_API_KEY","test-key");
    const transport=vi.fn().mockResolvedValue(new Response(JSON.stringify({error:{message:"provider details",code}}),{status}));
    vi.stubGlobal("fetch",transport);
    const response=await call(partialRequest);
    expect(response.status).toBe(expected);
    const output=await response.text();
    expect(output).toContain(message);
    expect(output).not.toContain("provider details");
    expect(transport).toHaveBeenCalledOnce();
  });

  it("останавливает запрос OpenAI по общему тайм-ауту",async()=>{
    vi.stubEnv("OPENAI_API_KEY","test-key");
    const deadline=new AbortController();
    const timeout=vi.spyOn(AbortSignal,"timeout").mockReturnValue(deadline.signal);
    const transport=vi.fn(async ()=>{
      deadline.abort(new DOMException("Timeout","TimeoutError"));
      throw deadline.signal.reason;
    });
    vi.stubGlobal("fetch",transport);
    try {
      const response=await call(partialRequest);
      expect(response.status).toBe(504);
      expect((await response.json()).error).toContain("не ответил вовремя");
      expect(timeout).toHaveBeenCalledWith(24_000);
      expect(transport).toHaveBeenCalledOnce();
    } finally { timeout.mockRestore(); }
  });

  it("преобразует сбой поставщика в понятную ошибку",async()=>{
    vi.stubEnv("OPENAI_API_KEY","test-key");
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({error:{message:"Unavailable"}}),{status:500})));
    const response=await call(makeRequest({...defaults,mode:"ai"},"Наука",seedWords.slice(0,3),[],0));
    expect(response.status).toBe(502);
    expect((await response.json()).error).toContain("Повторите запрос");
  });
});
