import { defaults, topics, type Evaluation, type Message, type Question, type Settings, type TutorRequest, type Word } from "./schema";
import { demoQuestion } from "./demo";
import { chooseWords, emptyStats, seedWords, type WordStats } from "./vocabulary";

export type WordStatus = "pending" | "correct" | "missing" | "incorrect";
export type Target = {word:Word; status:WordStatus; explanation?:string | null};
export type Session = {
  id:string; started:string; topic:TutorRequest["topic"]; settings:Settings; targets:Target[];
  messages:Message[]; recent:string[]; completed:number; skipped:number;
  phase:"answer" | "passed" | "next" | "finished"; walkthrough:boolean;
};
export type Summary = Pick<Session,"id"|"started"|"topic"|"settings"|"completed"|"skipped"> & {ended:string};
export type Store = {version:1; vocabulary:Word[]; settings:Settings; stats:Record<string,WordStats>; errors:Record<string,number>; history:Summary[]; session:Session | null; theme:"light"|"dark"; draft:string};

export function makeRequest(settings: Settings, topic: Session["topic"], words:Word[], history:Message[], turn:number, answer:string|null = null): TutorRequest {
  return {settings,topic,words,history:history.slice(-24).map(({role,text}) => ({role,text})),turn,answer,action:answer === null ? "question" : "evaluate"};
}

export function prepareSession(settings:Settings, words:Word[], stats:Store["stats"], random = Math.random) {
  const topic = settings.topic === "Случайная" ? topics[Math.floor(random() * topics.length)] : settings.topic;
  return {topic,words:chooseWords(words.filter(word => word.language === settings.target),stats,settings.words,[],random)};
}

function newTargets(words:Word[], question:Question):Target[] {
  return words.map(word => ({word:{...word,example:word.example || question.examples.find(item => item.word === word.term)?.example || ""},status:"pending"}));
}

function countShown(stats:Store["stats"], words:Word[]) {
  const updated = {...stats};
  for (const {id} of words) {
    const current = updated[id] ?? emptyStats;
    updated[id] = {...current,shown:current.shown + 1};
  }
  return updated;
}

export function begin(store:Store, settings:Settings, words:Word[], question:Question, walkthrough = false, now = new Date().toISOString()): Store {
  const session:Session = {
    id:crypto.randomUUID(),started:now,settings,topic:question.topic,targets:newTargets(words,question),
    messages:[{role:"tutor",text:question.question}],recent:words.map(word => word.id),
    completed:0,skipped:0,phase:"answer",walkthrough,
  };
  return {...store,session,settings,stats:countShown(store.stats,words),draft:""};
}

export function initialStore():Store {
  const store:Store = {version:1,vocabulary:seedWords,settings:defaults,stats:{},errors:{},history:[],session:null,theme:"light",draft:""};
  const words = seedWords.slice(0,3);
  return begin(store,defaults,words,demoQuestion(makeRequest(defaults,"Личный опыт",words,[],0)),true);
}

export function recordAnswer(store:Store, answer:string, evaluation:Evaluation, now = new Date().toISOString()): Store {
  const session = store.session;
  if (!session || session.phase !== "answer") return store;
  const stats = {...store.stats};
  const errors = {...store.errors};
  const targets = session.targets.map((target):Target => {
    if (target.status === "correct") return target;
    const analysis = evaluation.wordAnalysis.find(item => item.word === target.word.term);
    const correct = Boolean(analysis?.used && analysis.correct);
    const record = stats[target.word.id] ?? emptyStats;
    stats[target.word.id] = correct ? {...record,success:record.success+1,lastUsed:now} : {...record,failed:record.failed+1};
    return {...target,status:correct ? "correct" : analysis?.used ? "incorrect" : "missing",explanation:analysis?.explanation};
  });
  for (const mistake of evaluation.mistakes) {
    if (mistake.severity === "error") errors[mistake.type] = (errors[mistake.type] ?? 0) + 1;
  }
  const passed = targets.every(target => target.status === "correct");
  const messages:Message[] = [...session.messages,{role:"learner",text:answer,feedback:evaluation}];
  const reply = [evaluation.reply.trim(),passed ? "" : evaluation.nextQuestion.trim()].filter(Boolean).join("\n\n");
  if (reply) messages.push({role:"tutor",text:reply});
  return {...store,stats,errors,draft:"",session:{...session,targets,messages,completed:session.completed + Number(passed),phase:passed ? "passed" : "answer"}};
}

export function skipTask(store:Store): Store {
  const session = store.session;
  if (!session || session.phase !== "answer") return store;
  return {...store,draft:"",session:{...session,skipped:session.skipped+1,phase:"next"}};
}

export function finish(store:Store, now = new Date().toISOString()): Store {
  const session = store.session;
  if (!session || session.phase === "finished") return store;
  const {id,started,topic,settings,completed,skipped} = session;
  return {...store,draft:"",history:[{id,started,topic,settings,completed,skipped,ended:now},...store.history],session:{...session,phase:"finished"}};
}

export function nextWords(store:Store) {
  const session = store.session;
  if (!session) return [];
  if (session.walkthrough && session.completed === 1 && session.skipped === 0) {
    const words = seedWords.slice(3,6).map(seed => store.vocabulary.find(word => word.id === seed.id && word.term === seed.term));
    if (words.every(word => word !== undefined)) return words;
  }
  return chooseWords(store.vocabulary.filter(word => word.language === session.settings.target),store.stats,session.settings.words,session.recent);
}

export function advanceTask(store:Store, words:Word[], question:Question): Store {
  const session = store.session;
  if (!session || !["passed","next"].includes(session.phase)) return store;
  return {...store,draft:"",stats:countShown(store.stats,words),session:{...session,phase:"answer",targets:newTargets(words,question),recent:[...session.recent,...words.map(word => word.id)],messages:[...session.messages,{role:"tutor",text:question.question}]}};
}
