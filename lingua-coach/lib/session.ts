import type {DialogueTopic} from "./dialogue-topics";
import type {LearningEvent} from "./sync-learning";
import {emptyCardSets,selectCards,selection,type CardSets} from "./card-sets";
import type { SavedDialogue } from "./dialog-history";
import type { HanziLesson, HanziProgress } from "./hanzi";
import type { HanziNotebook } from "./hanzi-mnemonics";
import { defaults, topics, type Evaluation, type Message, type Question, type Settings, type TutorRequest, type Word } from "./schema";
import { demoQuestion } from "./demo";
import { chooseWords, emptyStats, seedWords, type WordStats } from "./vocabulary";

export type WordStatus = "pending" | "correct" | "missing" | "incorrect";
export type Target = {word:Word; status:WordStatus; explanation?:string | null};
export type Session = {
  id:string; started:string; topic:TutorRequest["topic"]; settings:Settings; targets:Target[];
  messages:Message[]; recent:string[]; completed:number; skipped:number;
  phase:"answer" | "passed" | "next" | "finished"; walkthrough:boolean; topicId?:string; setIds?:string[]; generatedWords?:Word[]; elapsedMs?:number; activeSince?:number; summaryDismissed?:boolean; scope?:{setId?:string;ids:string[];worked:string[];correct:number;attempts:number};
  outcomes?:{shown:string[];worked:string[];correct:number;attempts:number};
};
export type Summary = Pick<Session,"id"|"started"|"topic"|"settings"|"completed"|"skipped"> & {ended:string};
export type PendingReply={id:string;answer:string;text:string;failed:boolean};
export type TopicSnapshot = {session:Session; draft:string; interruptedReply?:PendingReply};
export type Store = {version:1; dialogueTopics?:DialogueTopic[]; activeTopicId?:string; learningEvents?:Record<string,LearningEvent>; statTargets?:Record<string,string>; cardSets?:CardSets; vocabulary:Word[]; settings:Settings; stats:Record<string,WordStats>; errors:Record<string,number>; history:Summary[]; dialogues?:SavedDialogue[]; session:Session | null; theme:"light"|"dark"; draft:string; interruptedReply?:PendingReply; topicSessions?:Record<string,TopicSnapshot>; hanziProgress?:HanziProgress; hanziLesson?:HanziLesson; hanziNotebook?:HanziNotebook};

export function pauseDialogue(session:Session,now=Date.now()):Session {
  if (session.activeSince===undefined) return session;
  return {...session,elapsedMs:(session.elapsedMs ?? 0)+Math.max(0,now-session.activeSince),activeSince:undefined};
}
export function activateDialogue(session:Session,now=Date.now()):Session {
  return session.activeSince!==undefined ? session : {...session,activeSince:now};
}
export const dialogueSnapshotKey=(session:Session)=>JSON.stringify([session.settings.target,session.topicId ?? session.topic]);
export function setDialogueTopic(store:Store,topicId:string,target:Settings["target"],fallbackTitle:string) {
  const session=store.session;
  const topicSessions={...store.topicSessions};
  if (session && session.phase!=="finished") topicSessions[dialogueSnapshotKey(session)]={
    session:pauseDialogue(session),draft:store.draft,interruptedReply:store.interruptedReply,
  };
  const key=JSON.stringify([target,topicId]);
  const saved=topicSessions[key];
  delete topicSessions[key];
  return {...store,activeTopicId:topicId,settings:{...store.settings,topic:fallbackTitle},topicSessions,
    session:saved ? pauseDialogue(saved.session) : null,draft:saved?.draft ?? "",interruptedReply:saved?.interruptedReply};
}

function topicKey(settings:Settings,topic:Session["topic"]) {
  return JSON.stringify([settings.target,topic]);
}

export function switchTopic(store:Store, topic:Session["topic"], create: (store:Store)=>Store):Store {
  const {session,draft,interruptedReply}=store;
  if (!session || session.topic===topic) return store;
  const topicSessions={...store.topicSessions,[topicKey(session.settings,session.topic)]:{session,draft,interruptedReply}};
  const saved=topicSessions[topicKey(session.settings,topic)];
  if (saved && compatibleTopic(store,saved)) return {...store,...saved,interruptedReply:saved.interruptedReply,topicSessions};
  return create({...store,topicSessions,interruptedReply:undefined});
}

function compatibleTopic(store:Store,snapshot:TopicSnapshot) {
  if (snapshot.session.settings.target!=="English" || !store.cardSets?.filters["en:dialogue"]) return true;
  const valid=new Set(dialogueVocabulary(store,"English").map(word=>word.id));
  return snapshot.session.targets.length>0 && snapshot.session.targets.every(target=>valid.has(target.word.id));
}

export function hasTopicSession(store:Store, topic:Session["topic"]) {
  const saved=store.session && store.topicSessions?.[topicKey(store.session.settings,topic)];
  return !!saved && compatibleTopic(store,saved);
}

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
    ...(!walkthrough && {outcomes:{shown:words.map(word=>word.id),worked:[],correct:0,attempts:0}}),
  };
  return {...store,session,settings,stats:countShown(store.stats,words),draft:""};
}

export function initialStore(walkthrough=true):Store {
  const store:Store = {version:1,vocabulary:seedWords,settings:defaults,stats:{},errors:{},history:[],session:null,theme:"light",draft:""};
  if (!walkthrough) return store;
  const words = seedWords.slice(0,3);
  return begin(store,defaults,words,demoQuestion(makeRequest(defaults,"Личный опыт",words,[],0)),true);
}

export function recordAnswer(store:Store, answer:string, evaluation:Evaluation, now = new Date().toISOString(), continuous = false): Store {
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
  const passed = (targets.length>0 || Boolean(session.outcomes && continuous)) && targets.every(target => target.status === "correct");
  const messages:Message[] = [...session.messages,{role:"learner",text:answer,...(!continuous && {feedback:evaluation})}];
  const reply = [evaluation.reply.trim(),passed ? "" : evaluation.nextQuestion.trim()].filter(Boolean).join("\n\n");
  if (reply) messages.push({role:"tutor",text:reply});
  return {...store,stats,errors,draft:"",session:{...session,targets,messages,completed:session.completed + Number(passed),phase:passed ? "passed" : "answer"}};
}

export function planConversationTurn(store:Store, answer:string, wordAnalysis:Evaluation["wordAnalysis"]):Store {
  let checked=recordAnswer(store,answer,{wordAnalysis,reply:"",nextQuestion:"",mistakes:[],allWordsUsed:false,
    correctedAnswer:"",nativeSpeakerVersion:"",naturalnessScore:0,examples:[]},undefined,true);
  let session=checked.session;
  if (!session) return checked;
  if (session.outcomes && checked!==store) {
    const before=store.session!.targets.filter(target=>target.status!=="correct");
    const solved=session.targets.filter(target=>target.status==="correct").map(target=>target.word.id);
    const outcomes=session.outcomes;
    session={...session,outcomes:{...outcomes,worked:[...new Set([...outcomes.worked,...solved])],
      attempts:outcomes.attempts+before.length,correct:outcomes.correct+before.filter(target=>solved.includes(target.word.id)).length}};
    checked={...checked,session};
  }
  if (session.scope) {
    const scope=session.scope;
    const pending=store.session!.targets.filter(target=>target.status!=="correct");
    const solved=session.targets.filter(target=>target.status==="correct").map(target=>target.word.id);
    const worked=[...new Set([...scope.worked,...solved])];
    const updated={...scope,worked,attempts:scope.attempts+pending.length,
      correct:scope.correct+pending.filter(target=>solved.includes(target.word.id)).length};
    const next={...checked,session:{...session,scope:updated}};
    if (session.phase!=="passed") return next;
    const words=scopedWords(next);
    if (!words.length) return finish(next);
    return {...next,stats:countShown(next.stats,words),session:{...next.session,phase:"answer",targets:words.map(word=>({word,status:"pending"}))}};
  }
  if (session.phase!=="passed") return checked;
  if (session.outcomes && session.completed+session.skipped>=session.settings.tasks) return finish(checked);
  const seen=new Set<string>();
  const candidates=dialogueVocabulary(store,session.settings.target).filter(word=>{
    const key=word.term.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
    if (word.language!==session.settings.target || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const outstanding=candidates.filter(word=>!session.outcomes?.worked.includes(word.id));
  const words=session.setIds ? randomUnseen(outstanding.length ? outstanding : candidates,session.settings.words,session.recent)
    : chooseWords(candidates,checked.stats,session.settings.words,session.recent);

  return {...checked,stats:countShown(checked.stats,words),session:{
    ...session,phase:"answer",outcomes:session.outcomes && {...session.outcomes,shown:[...new Set([...session.outcomes.shown,...words.map(word=>word.id)])]},targets:words.map(word=>({word,status:"pending"})),
    recent:[...session.recent,...words.map(word=>word.id)],
  }};
}

export function skipTask(store:Store): Store {
  const session = store.session;
  if (!session || session.phase !== "answer") return store;
  const skipped={...store,draft:"",session:{...session,skipped:session.skipped+1,phase:"next" as const}};
  return !session.scope && session.outcomes && skipped.session.completed+skipped.session.skipped>=session.settings.tasks ? finish(skipped) : skipped;
}

export function finish(store:Store, now = new Date().toISOString()): Store {
  const session = store.session;
  if (!session || session.phase === "finished") return store;
  const {id,started,topic,settings,completed,skipped} = session;
  return {...store,draft:"",history:[{id,started,topic,settings,completed,skipped,ended:now},...store.history],session:{...pauseDialogue(session,Date.parse(now)),phase:"finished"}};
}

export function dialogueVocabulary(store:Store,language:Settings["target"]) {
  const stored=store.vocabulary.filter(word=>word.language===language);
  const words=stored.length ? stored : (store.session?.generatedWords ?? []).filter(word=>word.language===language);
  const sets=store.cardSets ?? emptyCardSets;
  const selected=store.session?.setIds ?? selection(sets,"en","dialogue");
  return language==="English" ? selectCards(words,sets,"en",selected.length ? selected : ["all"]) : words;
}

export function shuffled<T>(items:readonly T[],random=Math.random) {
  const result=[...items];
  for(let i=result.length-1;i>0;i--) {
    const j=Math.floor(random()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}
export function randomUnseen<T extends {id:string}>(items:T[],count:number,seen:readonly string[]) {
  const fresh=items.filter(item=>!seen.includes(item.id));
  return shuffled(fresh.length ? fresh : items).slice(0,count);
}
function scopedWords(store:Store) {
  const session=store.session;
  if (!session?.scope) return [];
  const {ids,worked}=session.scope;
  const byId=new Map(store.vocabulary.map(word=>[word.id,word]));
  return ids.filter(id=>!worked.includes(id)).flatMap(id=>byId.get(id) ?? []).slice(0,session.settings.words);
}

export function nextWords(store:Store) {
  const session = store.session;
  if (!session) return [];
  if (session.scope) return scopedWords(store);
  if (!store.cardSets?.filters["en:dialogue"] && session.walkthrough && session.completed === 1 && session.skipped === 0) {
    const words = seedWords.slice(3,6).map(seed => store.vocabulary.find(word => word.id === seed.id && word.term === seed.term));
    if (words.every(word => word !== undefined)) return words;
  }
  const words=dialogueVocabulary(store,session.settings.target);
  const outstanding=words.filter(word=>!session.outcomes?.worked.includes(word.id));
  return session.setIds ? randomUnseen(outstanding.length ? outstanding : words,session.settings.words,session.recent) : chooseWords(words,store.stats,session.settings.words,session.recent);
}

export function advanceTask(store:Store, words:Word[], question:Question): Store {
  const session = store.session;
  if (!session) return store;
  return {...store,draft:"",stats:countShown(store.stats,words),session:{...session,topic:question.topic,phase:"answer",outcomes:session.outcomes && {...session.outcomes,shown:[...new Set([...session.outcomes.shown,...words.map(word=>word.id)])]},targets:newTargets(words,question),recent:[...session.recent,...words.map(word => word.id)],messages:[...session.messages,{role:"tutor",text:question.question}]}};
}
