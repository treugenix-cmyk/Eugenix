"use client";
import {PracticeSettings,Flash,FlashIcon,type Start} from "./Practice";

import { BookHeading } from "./ExerciseIcons";
import { Pause, Square } from "lucide-react";
import { DialogueTopics } from "./DialogueTopics";
import { ExerciseSetPicker } from "./ExerciseSetPicker";
import { defaultDialogueTopics, RANDOM_TOPIC, topicTitle } from "../lib/dialogue-topics";
import { DialogueToolbar } from "./DialogueToolbar";
import { ExerciseSummary } from "./ExerciseSummary";
import { HanziImport } from "./HanziImport";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BookOpen, ChartNoAxesColumnIncreasing, FileUp, FlaskConical, History, Languages, Layers, MessageCircle, MoreHorizontal, Moon, Settings2, Sparkles, Sun } from "lucide-react";
import { AIService } from "../lib/ai-service";
import { settingsSchema } from "../lib/schema";
import { activateDialogue, advanceTask, begin, finish, pauseDialogue, randomUnseen, setDialogueTopic, initialStore, makeRequest, planConversationTurn, nextWords, skipTask, type PendingReply, type Store } from "../lib/session";
import { StorageService } from "../lib/storage";
import { sessionLanguage } from "../lib/voice-config";
import { ConversationPanel } from "./ConversationPanel";
import { SessionSettings } from "./SessionSettings";
import { SettingsSelectGroup } from "./SettingsSelect";
import { HanziSettings } from "./HanziSettings";
import { SyncDialog,SyncIcon } from "./SyncDialog";
import {SyncClient,type SyncStatus} from "../lib/sync-client";
import {changesBetween,toRecords,type UserData} from "../lib/sync-state";
import {recordLearningChanges} from "../lib/sync-learning";
import { HanziTrainer } from "./HanziTrainer";
import {CardMembership,CardSetManager} from "./CardSets";
import {emptyCardSets,membership,pruneSets,selectCards,selection,updateMembership,type CardSets,type SetLanguage,type StudyMode} from "../lib/card-sets";
import {mergeHanziImport} from "../lib/hanzi-import";
import { restoreNotebook } from "../lib/hanzi-mnemonics";
import { StatisticsDashboard } from "./StatisticsDashboard";
import { VocabularyManager } from "./VocabularyManager";
import { VocabularyImport } from "./VocabularyImport";
import { normalize, seedWords } from "../lib/vocabulary";
import type { Word } from "../lib/schema";
import { archiveDialogue } from "../lib/dialog-history";
import { DialogueHistory } from "./DialogueHistory";
import { VoiceProvider, VoiceSettingsPanel, VoiceStatus, useVoice, useVoiceState } from "./VoiceControls";

import {storeLexical,type EnglishDialect} from "../lib/english-lexical";
import type {EnglishLexicalSuggestion} from "../lib/schema";
import {useEnglishLexical} from "./useEnglishLexical";

function HanziIcon({size}:{size:number}) {
  return <span className="nav-hanzi-icon" aria-hidden="true" style={{width:size,height:size,fontSize:size}}>字</span>;
}

const sections = [
  {id:"conversation",name:"Диалог",icon:MessageCircle,description:"Практикуйтесь в живом диалоге и переводите знакомые слова в активный словарь."},
  {id:"vocabulary",name:"Словарь",icon:BookOpen,description:"Соберите слова и выражения, которые хотите использовать в разговоре."},
  {id:"hanzi",name:"Иероглифы",icon:HanziIcon,description:""},
  {id:"flash",name:"Карточки",icon:FlashIcon,description:""},
  {id:"sets",name:"Наборы",icon:Layers,description:""},
  {id:"history",name:"История",icon:History,description:""},
  {id:"import",name:"Импорт",icon:FileUp,description:"Загрузите файл со словами или вставьте список."},
  {id:"settings",name:"Настройки",icon:Settings2,description:""},
  {id:"statistics",name:"Статистика",icon:ChartNoAxesColumnIncreasing,description:"Следите за прогрессом и возвращайтесь к сложным словам."},
] as const;
type Section = typeof sections[number]["id"];

const serverStore = initialStore(false);
let browserStore: Store | undefined;
const subscribers = new Set<()=>void>();
const subscribe = (listener:()=>void) => {
  subscribers.add(listener);
  return ()=>{subscribers.delete(listener);};
};
const getStore = () => {
  if (!browserStore) {
    const saved=StorageService.load();
    const session=saved.session && {...saved.session,activeSince:undefined};
    browserStore=session?.walkthrough && session.messages.every(item=>item.role!=="learner") ? {...saved,session:null} : archiveDialogue({...saved,session},session);
  }
  return browserStore;
};
const getServerStore = () => serverStore;

function describeError(error:unknown) {
  if (error instanceof TypeError) return "Не удалось подключиться к серверу. Проверьте соединение и повторите попытку.";
  if (error instanceof Error && ["TimeoutError","AbortError"].includes(error.name)) return "Сервер не ответил вовремя. Повторите попытку.";
  if (error instanceof Error && error.name === "ZodError") return "Сервис вернул неожиданный ответ. Повторите попытку.";
  return error instanceof Error ? error.message : "Возникла ошибка. Повторите попытку.";
}

export default function Trainer() {
  return <VoiceProvider><TrainerContent/></VoiceProvider>;
}

function TrainerContent() {
  const {service,settings:voiceSettings,history:voiceHistory,setSettings:setVoiceSettings,replaceHistory}=useVoice();
  const {tutorSpeechId}=useVoiceState();
  const store=useSyncExternalStore(subscribe,getStore,getServerStore);
  const currentView=useRef<Section>("conversation");
  const mobileMore=useRef<HTMLDetailsElement>(null);
  const desktopMore=useRef<HTMLDetailsElement>(null);
  const [section,setSection]=useState<Section>("conversation");
  const [dictionaryLanguage,setDictionaryLanguage]=useState<SetLanguage>("en");
  const [importLanguage,setImportLanguage]=useState<SetLanguage>("en");
  const [manageTopics,setManageTopics]=useState(false);
  const [pendingTopic,setPendingTopic]=useState<string>();
  const [afterSummary,setAfterSummary]=useState<string>();
  const changeTopicDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    if (pendingTopic && !changeTopicDialog.current?.open) changeTopicDialog.current?.showModal();
  },[pendingTopic]);
  const shell=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const viewport=window.visualViewport;
    if (!viewport) return;
    const update=()=>shell.current?.style.setProperty("--app-visible-height",viewport.height+"px");
    update();
    viewport.addEventListener("resize",update);
    return ()=>viewport.removeEventListener("resize",update);
  },[]);
  const [hanziOpened,setHanziOpened]=useState(false);
  const [hanziMode,setHanziMode]=useState<"lesson"|"test">("lesson");
  const [hanziRun,setHanziRun]=useState(0);
  const [setId,setSetId]=useState<string>();
  const sets=store.cardSets ?? emptyCardSets;
  const currentSet=sets.sets.find(set=>set.id===setId);
  const [available,setAvailable]=useState(false);
  const [busy,setBusy]=useState("");
  const [pendingReply,setPendingReply]=useState<PendingReply|null>(null);
  const [error,setError]=useState("");
  const [autoBlocked,setAutoBlocked]=useState(false);
  const [storageWarning,setStorageWarning]=useState(false);
  const locked=useRef(false);
  const dialogueJob=useRef<AbortController|null>(null);
  const dialogueViewEpoch=useRef(0);
  const session=store.session;
  const dialogueTopics=store.dialogueTopics ?? defaultDialogueTopics;
  const topicId=store.activeTopicId ?? session?.topicId ?? session?.topic ?? store.settings.topic;
  const dialogueTopic=dialogueTopics.some(topic=>topic.id===topicId) ? topicId : RANDOM_TOPIC;
  const dialogueFilters=session?.phase!=="finished" && session?.setIds
    ? session.setIds : selection(sets,"en","dialogue").filter(id=>sets.sets.some(set=>set.language==="en" && set.id===id));
  const dialogueState=!session || session.phase==="finished" ? "idle" : session.activeSince===undefined ? "paused" : "active";
  const dialogueOutcome=session?.scope ?? session?.outcomes;
  const dialogueTotal=session?.scope ? new Set([...session.scope.ids,...session.scope.worked]).size : session?.outcomes?.shown.length ?? 0;
  const tab=sections.find(item=>item.id===section)!;

  useEffect(()=>{
    const signal=AbortSignal.timeout(5000);
    fetch("/api/tutor",{cache:"no-store",signal}).then(response=>response.json()).then(data=>setAvailable(data.available===true)).catch(()=>{});
  },[]);

  const commit=useCallback((update:(previous:Store)=>Store,requirePersistence=false)=>{
    const previous=getStore();
    const updated=update(previous);
    const next=updated.cardSets && (updated.vocabulary!==previous.vocabulary || updated.hanziNotebook?.cards!==previous.hanziNotebook?.cards)
      ? {...updated,cardSets:pruneSets(updated.cardSets,updated.vocabulary.filter(word=>word.language==="English").map(word=>word.id),updated.hanziNotebook?.cards.map(card=>card.id) ?? [])}
      : updated;
    if (updated===previous) return true;
    const candidate=recordLearningChanges(previous,next.session?.messages===previous.session?.messages ? next : archiveDialogue(next,next.session));
    const saved=StorageService.save(candidate);
    setStorageWarning(!saved);
    if (!saved && requirePersistence) return false;
    browserStore=candidate;
    subscribers.forEach(listener=>listener());
    return saved;
  },[]);

  const [syncOpen,setSyncOpen]=useState(false);
  const [syncAutomatic,setSyncAutomatic]=useState(true);
  const [syncStatus,setSyncStatus]=useState<SyncStatus>({state:"pending",pending:0});
  const syncClient=useRef<SyncClient|null>(null);
  const syncData:UserData={store,voice:{settings:voiceSettings,history:voiceHistory}};
  const currentSync=useRef<{read:()=>UserData;apply:(value:UserData)=>boolean;safe:()=>boolean}>({
    read:()=>syncData,apply:()=>false,safe:()=>false,
  });
  const applySynced=(value:UserData)=>{
    if (!StorageService.save(value.store)) return false;
    if (JSON.stringify(value.voice.settings)!==JSON.stringify(voiceSettings)) setVoiceSettings(value.voice.settings);
    if (JSON.stringify(value.voice.history)!==JSON.stringify(voiceHistory)) replaceHistory(value.voice.history);
    browserStore=value.store;
    subscribers.forEach(listener=>listener());
    return true;
  };
  useEffect(()=>{
    currentSync.current={
      read:()=>({store:getStore(),voice:{settings:voiceSettings,history:voiceHistory}}),
      apply:applySynced,
      safe:()=>currentView.current!=="hanzi" && !locked.current &&
        !document.activeElement?.matches("input,textarea,[contenteditable=true]") &&
        !document.querySelector(".lex-options, .hanzi-edit input, .hanzi-edit textarea"),
    };
  });
  useEffect(()=>{
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/offline.js").catch(()=>{});
    const client=new SyncClient({
      read:()=>currentSync.current.read(),apply:value=>currentSync.current.apply(value),
      safe:()=>currentSync.current.safe(),report:setSyncStatus,
    });
    syncClient.current=client;
    let auto=true;
    try {auto=localStorage.getItem("lingua-coach-sync-automatic")!=="off";} catch {}
    queueMicrotask(()=>setSyncAutomatic(auto));
    return client.start(auto);
  },[]);
  const sharedSnapshot=useRef<ReturnType<typeof toRecords>|undefined>(undefined);
  useEffect(()=>{
    const next=toRecords({store,voice:{settings:voiceSettings,history:voiceHistory}});
    if (!sharedSnapshot.current || changesBetween(sharedSnapshot.current,next).length) syncClient.current?.changed();
    sharedSnapshot.current=next;
  },[store,voiceSettings,voiceHistory]);
  useEffect(()=>{syncClient.current?.resumeProjection();},[section]);

  function changeSyncAutomatic(value:boolean) {
    try {localStorage.setItem("lingua-coach-sync-automatic",value ? "on" : "off");}
    catch {setStorageWarning(true);return;}
    setSyncAutomatic(value);
    syncClient.current?.setAutomatic(value);
  }

  const dialect=voiceSettings.language==="en-US" ? "en-US" : "en-GB";
  const saveLexical=useCallback((id:string,key:string,answer:EnglishLexicalSuggestion,requestedDialect:EnglishDialect)=>commit(value=>{
    const current=value.vocabulary.find(word=>word.id===id);
    if (!current) return value;
    const updated=storeLexical(current,key,answer,requestedDialect);
    return updated===current ? value : {...value,vocabulary:value.vocabulary.map(word=>word.id===id ? updated : word)};
  },true),[commit]);
  const englishLexical=useEnglishLexical(store.vocabulary,dialect,saveLexical);
  const lexicalControls=(word:Word)=>word.language==="English" ? {
    dialect:dialect as EnglishDialect,failed:englishLexical.failed(word),onRetry:()=>englishLexical.retry(word.id),
  } : undefined;

  function changeSets(update:(data:CardSets)=>CardSets) {
    commit(value=>({...value,cardSets:update(value.cardSets ?? emptyCardSets)}));
  }
  function setMembership(language:SetLanguage,id:string,ids:string[]) {
    changeSets(value=>updateMembership(value,[id],language,ids));
  }
  function exclude(language:SetLanguage,id:string) {
    if (currentSet) changeSets(value=>updateMembership(value,[id],language,membership(value,id,language).filter(set=>set!==currentSet.id)));
  }
  function applyFilter(language:SetLanguage,mode:StudyMode,ids:string[]) {
    commit(value=>{
      const data=value.cardSets ?? emptyCardSets;
      const updated={...value,cardSets:{...data,filters:{...data.filters,[`${language}:${mode}`]:ids}}};
      const current=value.session;
      if (language!=="en" || !current || current.phase==="finished" || current.settings.target!=="English") return updated;
      const pool=selectCards(value.vocabulary.filter(word=>word.language==="English"),data,"en",ids.length ? ids : ["all"]);
      const worked=current.scope?.worked ?? current.outcomes?.worked ?? [];
      const allowed=new Set(pool.map(word=>word.id));
      const targets=current.targets.filter(target=>allowed.has(target.word.id));
      const pending=targets.filter(target=>target.status!=="correct");
      const replacements=randomUnseen(pool.filter(word=>!worked.includes(word.id) && !targets.some(target=>target.word.id===word.id)),
        Math.max(0,current.settings.words-pending.length),current.recent);
      const scope=ids.length ? {ids:pool.map(word=>word.id),worked,correct:current.outcomes?.correct ?? 0,attempts:current.outcomes?.attempts ?? 0} : undefined;
      const merged={...updated,session:{...current,scope,setIds:ids,
        outcomes:current.outcomes && {...current.outcomes,shown:[...new Set([...current.outcomes.shown,...replacements.map(word=>word.id)])]},
        recent:[...current.recent,...replacements.map(word=>word.id)],
        targets:[...targets,...replacements.map(word=>({word,status:"pending" as const}))]}};
      return scope && scope.ids.every(id=>worked.includes(id)) ? finish(merged) : merged;
    });
  }

  function switchDialogueTopic(id:string) {
    commit(value=>{
      const entry=(value.dialogueTopics ?? defaultDialogueTopics).find(item=>item.id===id);
      return setDialogueTopic(value,entry?.id ?? RANDOM_TOPIC,value.session?.settings.target ?? value.settings.target,
        entry ? topicTitle(entry,value.settings.target) : RANDOM_TOPIC);
    },true);
  }
  function chooseTopic(id:string) {
    if (locked.current || id===dialogueTopic) return;
    if (getStore().session && getStore().session?.phase!=="finished") setPendingTopic(id);
    else switchDialogueTopic(id);
  }
  function saveTopics(titles:string[],id?:string) {
    const next=titles.map(title=>({id:crypto.randomUUID(),title}));
    const saved=commit(value=>({...value,dialogueTopics:id
      ? (value.dialogueTopics ?? defaultDialogueTopics).map(topic=>topic.id===id ? {...topic,title:titles[0]} : topic)
      : [...(value.dialogueTopics ?? defaultDialogueTopics),...next]}),true);
    return saved ? next[0]?.id : undefined;
  }
  function removeTopic(id:string) {
    commit(value=>{
      const next={...value,dialogueTopics:(value.dialogueTopics ?? defaultDialogueTopics).filter(item=>item.id!==id)};
      return dialogueTopic===id ? setDialogueTopic(next,RANDOM_TOPIC,value.session?.settings.target ?? value.settings.target,RANDOM_TOPIC) : next;
    },true);
  }
  function stopDialogue() {
    dialogueJob.current?.abort();
    setPendingReply(null);
    service.cancelRecording();service.stopSpeech();
    commit(value=>finish({...value,interruptedReply:undefined}),true);
  }

  const [startFlash,setFlash]=useState<Start>({lang:"en"});
  useEffect(()=>{
    function open(event:Event){
      navigate("flash");
      setFlash({...((event as CustomEvent<Start>).detail),set:section==="sets"?currentSet?.id:undefined});
    }
    window.addEventListener("lingua-flash",open);
    return ()=>window.removeEventListener("lingua-flash",open);
  });
  function navigate(next:Section) {
    if(next==="flash"){service.unlockAudio();setFlash({lang:dictionaryLanguage})}
    if (mobileMore.current) mobileMore.current.open=false;
    if (desktopMore.current) desktopMore.current.open=false;
    if (currentView.current==="conversation" && next!=="conversation") {
      dialogueViewEpoch.current++;
      commit(value=>value.session && value.session.phase!=="finished" ? {...value,session:pauseDialogue(value.session)} : value);
    }
    currentView.current=next;
    service.cancelRecording();service.stopSpeech();setSection(next);setError("");
    if (next==="hanzi") {
      setHanziOpened(true);
      service.unlockAudio();
    }
    window.scrollTo(0,0);
  }

  useEffect(()=>{
    const pause=()=>commit(value=>value.session?.activeSince!==undefined
      ? {...value,session:pauseDialogue(value.session)} : value);
    window.addEventListener("pagehide",pause);
    return ()=>window.removeEventListener("pagehide",pause);
  },[commit]);

  const run=useCallback(async (label:string,action:(signal:AbortSignal)=>Promise<void>)=>{
    if (locked.current) return;
    const controller=new AbortController();
    dialogueJob.current=controller;
    locked.current=true;setBusy(label);setError("");
    try {await action(controller.signal);}
    catch (error) {if(!controller.signal.aborted){setError(describeError(error));setAutoBlocked(true);}}
    finally {dialogueJob.current=null;locked.current=false;setBusy("");}
  },[]);

  const next = useCallback(async ()=>{
    const previous=getStore();
    const current=previous.session;
    if (!current || current.activeSince===undefined || !["passed","next"].includes(current.phase)) return;
    await run("Готовим следующий вопрос…",async signal=>{
      const words=nextWords(previous);
      const question=await AIService.question(makeRequest(current.settings,current.topic,words,current.messages,Math.max(1,current.completed+current.skipped)),signal);
      signal.throwIfAborted();
      commit(value=>value.session?.id===current.id ? advanceTask(value,words,question) : value);
      if (voiceSettings.autoTutor && currentView.current==="conversation") {
        const id=`${current.id}-${current.messages.length}`;
        service.beginTutorSpeech(id,sessionLanguage(current.settings.target));
        service.appendTutorSpeech(id,question.question,true);
      }
    });
  },[commit,run,service,voiceSettings.autoTutor]);

  useEffect(()=>{
    if (section!=="conversation" || !session || session.activeSince===undefined || session.settings.advance!=="Автоматический" || !["passed","next"].includes(session.phase) || autoBlocked || busy || tutorSpeechId) return;
    const timer=window.setTimeout(()=>void next(),900);
    return ()=>window.clearTimeout(timer);
  },[session,autoBlocked,busy,tutorSpeechId,next,section]);

  function submit() {
    const snapshot=getStore();
    const active=snapshot.session;
    const answer=snapshot.draft.trim();
    if (!answer || !active || active.phase!=="answer") return;
    void run("Проверяем ответ…",async signal=>{
      const current={...snapshot,session:activateDialogue(active)};
      commit(value=>({...value,session:current.session}));
      const pending=active.targets.filter(target=>target.status!=="correct").map(target=>target.word);
      const request=makeRequest(active.settings,active.topic,pending,active.messages,active.completed+active.skipped,answer);
      const id=`${active.id}-${active.messages.length+1}`;
      const draftReply={id,answer,text:"",failed:false};
      let text="";
      setPendingReply(draftReply);
      commit(store=>({...store,interruptedReply:{...draftReply,failed:true}}));
      if (voiceSettings.autoTutor) service.beginTutorSpeech(id,sessionLanguage(active.settings.target));
      try {
        const analysis=await AIService.checkWords(request,signal);
        signal.throwIfAborted();
        const plan=planConversationTurn(current,answer,analysis);
        const planned=plan.session!;
        if (planned.phase==="finished") {
          commit(store=>({...store,stats:{...store.stats,...plan.stats},history:plan.history,draft:"",interruptedReply:undefined,session:{...planned,elapsedMs:pauseDialogue(store.session ?? planned).elapsedMs,activeSince:undefined}}));
          service.stopTutorSpeech(id);
          setPendingReply(null);
          return;
        }
        const words=planned.targets.filter(target=>target.status!=="correct").map(target=>target.word);
        const continuation=makeRequest(planned.settings,planned.topic,words,planned.messages,planned.completed+planned.skipped,answer);
        const final=await AIService.continueConversation(continuation,delta=>{
          text+=delta;
          setPendingReply({...draftReply,text});
          if(currentView.current==="conversation") service.appendTutorSpeech(id,delta);
        },signal);
        signal.throwIfAborted();
        commit(store=>({...store,stats:{...store.stats,...plan.stats},draft:"",interruptedReply:undefined,
          session:{...planned,activeSince:store.session?.activeSince,elapsedMs:store.session?.elapsedMs,messages:[...planned.messages,{role:"tutor",text:final}]}}));
        if(currentView.current==="conversation") service.appendTutorSpeech(id,final.startsWith(text.trimStart()) ? final.slice(text.trimStart().length) : "",true);
        setPendingReply(null);
        setAutoBlocked(false);
      } catch (error) {
        service.stopTutorSpeech(id);
        if (!signal.aborted) commit(store=>({...store,interruptedReply:{...draftReply,text,failed:true}}));
        setPendingReply(null);
        throw error;
      }
    });
  }
  function start(ids:string[]=dialogueFilters,id=dialogueTopic,repeat?:NonNullable<Store["session"]>,forceEnglish=false) {
    const current=getStore();
    service.stopSpeech();
    if (voiceSettings.autoTutor) service.unlockAudio();
    const viewEpoch=dialogueViewEpoch.current;
    void run("Готовим сессию…",async signal=>{
      const parsed=settingsSchema.safeParse(repeat?.settings ?? current.settings);
      if (!parsed.success) throw new Error("Проверьте параметры сессии.");
      const topics=current.dialogueTopics ?? defaultDialogueTopics;
      const chosen=id===RANDOM_TOPIC ? topics[Math.floor(Math.random()*topics.length)] : topics.find(item=>item.id===id);
      const target=forceEnglish ? "English" : parsed.data.target;
      const title=repeat?.topic ?? (chosen && topicTitle(chosen,target));
      if (!title) throw new Error("Добавьте тему, чтобы начать диалог.");
      const settings={...parsed.data,topic:title,target};
      const vocabulary=current.vocabulary.filter(word=>word.language===target);
      const pool=target==="English" && ids.length ? selectCards(vocabulary,current.cardSets ?? emptyCardSets,"en",ids) : vocabulary;
      if (target==="English" && ids.length && !pool.length) throw new Error("В выбранных наборах нет слов для диалога.");
      const words=randomUnseen(!pool.length && !ids.length && target==="English" && settings.mode==="demo"
        ? seedWords : pool,settings.words,[]);
      const request=makeRequest(settings,title,words,[],0);
      const question=await AIService.question({...request,generateWords:target==="English" && !ids.length && !pool.length && settings.mode==="ai"},signal);
      const generated=question.generatedWords?.flatMap(({term,translation},index,all)=>
        /\p{Script=Latin}/u.test(term) && !/\p{Script=Cyrillic}/u.test(term) && all.findIndex(item=>normalize(item.term)===normalize(term))===index
          ? [{id:`session-word:${normalize(term)}`,term,translation,example:"",language:target}] : []) ?? [];
      const targets=words.length ? words : generated.slice(0,settings.words);
      signal.throwIfAborted();
      commit(value=>{
        const result=begin({...value,interruptedReply:undefined},settings,targets,question);
        const session=result.session!;
        const running=currentView.current==="conversation" && viewEpoch===dialogueViewEpoch.current ? activateDialogue(session) : session;
        return {...result,activeTopicId:id,settings:value.settings,session:{...running,topicId:id,elapsedMs:0,setIds:ids,
          ...(!pool.length && targets.length && {generatedWords:targets}),
          ...(target==="English" && ids.length ? {scope:{ids:pool.map(word=>word.id),worked:[],correct:0,attempts:0}} : {})}};
      });
      setPendingReply(null);setAutoBlocked(false);
      const started=getStore().session;
      if (voiceSettings.autoTutor && started?.activeSince!==undefined) {
        const speechId=`${started.id}-0`;
        service.beginTutorSpeech(speechId,sessionLanguage(started.settings.target));
        service.appendTutorSpeech(speechId,question.question,true);
      }
    });
  }
  function resumeDialogue() {
    const current=getStore().session;
    if (!current || current.phase==="finished") return;
    void run("Продолжаем разговор…",async signal=>{
      commit(value=>value.session?.id===current.id ? {...value,session:activateDialogue(value.session)} : value);
      const words=current.targets.filter(item=>item.status!=="correct").map(item=>item.word);
      const question=await AIService.question({...makeRequest(current.settings,current.topic,words,current.messages,Math.max(1,current.completed+current.skipped)),resume:true},signal);
      signal.throwIfAborted();
      commit(value=>value.session?.id===current.id ? {...value,session:{...value.session,phase:"answer",
        messages:[...value.session.messages,{role:"tutor",text:question.question}]}} : value);
    });
  }
  function skip() {
    if (locked.current) return;
    setError("");
    setPendingReply(null);
    commit(value=>skipTask({...value,interruptedReply:undefined}));
    void next();
  }

  function importHanzi(rows:Parameters<typeof mergeHanziImport>[1],merge:boolean,ids:string[]) {
    return commit(value=>{
      const notebook=mergeHanziImport(restoreNotebook(value.hanziNotebook,value.hanziLesson),rows,merge);
      const imported=new Set(rows.filter(row=>row.status!=="error").map(row=>row.char));
      return {...value,hanziNotebook:notebook,cardSets:ids.length ? updateMembership(value.cardSets ?? emptyCardSets,
        notebook.cards.filter(card=>imported.has(card.char)).map(card=>card.id),"zh",ids,true) : value.cardSets};
    },true);
  }
  function addImportedWords(candidates:Word[],terms:string[],ids:string[]) {
    let count=0;
    commit(previous=>{
      const key=(word:Word)=>JSON.stringify([word.language,normalize(word.term)]);
      const seen=new Set(previous.vocabulary.map(key));
      const added=candidates.filter(word=>{
        const normalized=key(word);
        if (seen.has(normalized)) return false;
        seen.add(normalized);
        return true;
      });
      count=added.length;
      const vocabulary=[...previous.vocabulary,...added];
      const termsToLink=new Set(terms.map(normalize));
      return {...previous,vocabulary,cardSets:ids.length ? updateMembership(previous.cardSets ?? emptyCardSets,
        vocabulary.filter(word=>word.language==="English" && termsToLink.has(normalize(word.term))).map(word=>word.id),"en",ids,true) : previous.cardSets};
    });
    return count;
  }

  function updateDictionaryCard(id:string,update:(word:Word)=>Word|undefined) {
    let valid=false;
    const saved=commit(previous=>{
      const original=previous.vocabulary.find(word=>word.id===id);
      const word=original && update(original);
      if (!word || previous.vocabulary.some(other=>other.id!==id && other.language===word.language && normalize(other.term)===normalize(word.term))) return previous;
      valid=true;
      return {...previous,vocabulary:previous.vocabulary.map(item=>item.id===id ? word : item)};
    },true);
    return valid && saved;
  }

  const dark=store.theme==="dark";
  const toggleTheme=()=>commit(value=>({...value,theme:dark?"light":"dark"}));
  const themeLabel=dark?"Включить светлую тему":"Включить тёмную тему";
  return <div className="app-shell" ref={shell} data-section={section} data-theme={store.theme}>
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Languages size={23}/></div><div><strong>Lingua<span>Coach</span></strong><small>ЯЗЫКОВОЙ ТРЕНАЖЁР</small></div></div>
      <nav aria-label="Основная навигация">
        <div className="nav-caption">ПРОСТРАНСТВО</div>
        {sections.slice(0,4).map(({id,name,icon:Icon})=><button type="button" key={id} className={`nav-item ${section===id?"selected":""}`} aria-current={section===id?"page":undefined} onClick={()=>navigate(id)}><Icon size={19}/><span>{name}</span></button>)}
        <details ref={desktopMore} className="desktop-more"><summary className="nav-item"><MoreHorizontal size={19}/>Ещё</summary>
        {sections.slice(4).map(({id,name,icon:Icon})=><button type="button" key={id} className={`nav-item ${section===id?"selected":""}`} aria-current={section===id?"page":undefined} onClick={()=>navigate(id)}><Icon size={19}/><span>{name}</span></button>)}
        </details>
      </nav>
      <div className="sidebar-bottom">
        <div className="mode-card"><div><FlaskConical size={17}/><strong>{session?.settings.mode==="ai"?"OpenAI":"Деморежим"}</strong></div><p>{session?.settings.mode==="ai"?"Живой диалог и подробный анализ ответа.":"Готовые вопросы и упрощённая проверка слов."}</p></div>
        <button className="nav-item theme-button" aria-label={themeLabel} onClick={toggleTheme}>{dark?<Sun size={18}/>:<Moon size={18}/>}<span>{dark?"Светлая тема":"Тёмная тема"}</span></button>
      </div>
    </aside>
    <nav className="mobile-nav" aria-label="Мобильная навигация"
      onKeyDown={event=>{if(event.key==="Escape" && mobileMore.current?.open) {
        mobileMore.current.open=false;mobileMore.current.querySelector("summary")?.focus();
      }}}>
      {sections.slice(0,4).map(({id,name,icon:Icon})=><button key={id} type="button" className="mobile-tab"
        aria-current={section===id?"page":undefined} onClick={()=>navigate(id)}><Icon size={21}/><span>{name}</span></button>)}
      <details ref={mobileMore} className="mobile-more">
        <summary className="mobile-tab" data-current={sections.slice(4).some(item=>item.id===section)}><MoreHorizontal size={22}/><span>Ещё</span></summary>
        <div className="mobile-more-menu">
          {sections.slice(4).map(({id,name,icon:Icon})=><button type="button" key={id} className="nav-item"
            aria-current={section===id?"page":undefined} onClick={()=>navigate(id)}><Icon size={18}/><span>{name}</span></button>)}
        </div>
      </details>
    </nav>
    <main className={`workspace ${section==="conversation"?"conversation-page":""}`}>
      {section!=="conversation" && section!=="history" && section!=="vocabulary" && section!=="import" && section!=="hanzi" && section!=="sets" && section!=="flash" && <header className="page-header">
        <div className="breadcrumb"><Sparkles size={15}/><span>Тренировка</span><i/> <span>{tab.name}</span></div>
        <div className="page-heading">
          <div><h1>{tab.name}</h1>{tab.description && <p>{tab.description}</p>}</div>
        </div>
      </header>}
      {storageWarning && <div className="notice danger" role="alert">Хранилище браузера недоступно или заполнено. Последние изменения могут потеряться после обновления.</div>}
      <VoiceStatus/>
      {section==="history" && <DialogueHistory store={store} commit={commit}/>}
      {section==="conversation" && <DialogueToolbar settings={session && session.phase!=="finished" ? session.settings : store.settings}
        topics={dialogueTopics} topic={dialogueTopic} state={dialogueState} busy={!!busy}
        onChoose={chooseTopic} onAdd={title=>{const id=saveTopics([title]);if(id) chooseTopic(id);}}
        onPlay={()=>{if(dialogueState==="active") stopDialogue();else if(dialogueState==="paused") resumeDialogue();else start();}}
        picker={<ExerciseSetPicker data={sets} language="en" value={dialogueFilters} disabled={!!busy} onApply={ids=>applyFilter("en","dialogue",ids)}/>}
      />}
      {section==="conversation" && (session ? <ConversationPanel key={session.id} session={session} draft={store.draft} busy={busy} error={error} pendingReply={pendingReply ?? store.interruptedReply ?? null} onDraft={draft=>commit(value=>({...value,draft}))} onSend={submit} onSkip={skip}/> : error ? <p role="alert">{error}</p> : busy ? <p role="status">{busy}</p> : null)}
      {section==="conversation" && pendingTopic && <dialog ref={changeTopicDialog} className="modal exercise-options" aria-label="Завершить тренировку?"
        onCancel={()=>setPendingTopic(undefined)} onClick={event=>{if(event.target===event.currentTarget)setPendingTopic(undefined);}}>
        <h2>Завершить тренировку?</h2>
        <p>У вас есть незавершённая тренировка по теме {session?.topic}. Что вы хотите сделать?</p>
        <div className="exercise-summary-actions">
          <button type="button" className="button exercise-primary" onClick={()=>{setAfterSummary(pendingTopic);setPendingTopic(undefined);stopDialogue();}}><Square size={15}/>Завершить</button>
          <button type="button" className="button exercise-secondary" onClick={()=>{switchDialogueTopic(pendingTopic);setPendingTopic(undefined);}}><Pause size={15}/>Приостановить</button>
        </div>
      </dialog>}
      {section==="conversation" && session?.phase==="finished" && !session.summaryDismissed && !busy && <ExerciseSummary key={`dialogue-summary-${session.id}`}
        started={Date.parse(session.started)} elapsedMs={session.elapsedMs}
        done={dialogueOutcome?.worked.length ?? 0} total={dialogueTotal}
        percent={dialogueOutcome?.attempts ? Math.round(100*dialogueOutcome.correct/dialogueOutcome.attempts) : undefined}
        onRepeat={()=>{setAfterSummary(undefined);start(session.setIds ?? dialogueFilters,session.topicId ?? dialogueTopic,session);}}
        onFinish={()=>{if(afterSummary){switchDialogueTopic(afterSummary);setAfterSummary(undefined);}
          else commit(value=>value.session?.id===session.id ? {...value,session:{...value.session,summaryDismissed:true}} : value);}}/>}
      {section==="vocabulary" && dictionaryLanguage==="en" && <VocabularyManager words={store.vocabulary.filter(word=>word.language==="English")} allWords={store.vocabulary} settings={{...store.settings,target:"English"}}
        header={<BookHeading title="Словарь" language={dictionaryLanguage} onLanguage={value=>{setDictionaryLanguage(value);if(value==="zh") setHanziOpened(true);}}/>}
        lexical={lexicalControls} membership={word=><CardMembership iconOnly data={sets} language="en" id={word.id} onApply={ids=>setMembership("en",word.id,ids)}/>}
        onChange={words=>commit(value=>({...value,vocabulary:[...value.vocabulary.filter(word=>word.language!=="English"),...words]}))}
        onOpenImport={()=>{setImportLanguage("en");navigate("import");}} onUpdate={updateDictionaryCard}/>}
      {section==="import" && <BookHeading title="Импорт" language={importLanguage} onLanguage={setImportLanguage}/>}
      {section==="import" && (importLanguage==="en" ? <VocabularyImport sets={sets} words={store.vocabulary} language="English" native={store.settings.native}
        onImport={addImportedWords} onOpenVocabulary={()=>{setDictionaryLanguage("en");navigate("vocabulary");}}/>
        : <HanziImport sets={sets} inline notebook={restoreNotebook(store.hanziNotebook,store.hanziLesson)} onBack={()=>navigate("vocabulary")} onImport={importHanzi}/>)}
      {section==="statistics" && <StatisticsDashboard store={store}/>}
      {section==="sets" && <CardSetManager data={sets} onChange={changeSets} active={currentSet} onOpen={id=>{setSetId(id);if (id) setHanziOpened(true);}}
        onLaunch={(set,mode)=>{
          if (set.language==="zh") {
            applyFilter("zh",mode,[set.id]);
            if (mode==="lesson") commit(value=>{
              const notebook=restoreNotebook(value.hanziNotebook,value.hanziLesson);
              const ids=new Set(selectCards(notebook.cards,value.cardSets ?? emptyCardSets,"zh",[set.id]).map(card=>card.id));
              return {...value,hanziNotebook:{...notebook,cardLesson:{stage:"study",completed:notebook.cardLesson?.completed.filter(id=>!ids.has(id)) ?? []}}};
            });
            setHanziRun(value=>value+1);setHanziMode(mode);navigate("hanzi");
          }
          else {
            applyFilter("en","dialogue",[set.id]);
            navigate("conversation");
            if (getStore().session && getStore().session?.phase!=="finished") return;
            start([set.id],dialogueTopic,undefined,true);
          }
        }} content={currentSet?.language==="en" && <VocabularyManager
          words={selectCards(store.vocabulary.filter(word=>word.language==="English"),sets,"en",[currentSet.id])}
          settings={store.settings} allWords={store.vocabulary} onExclude={id=>exclude("en",id)}
          onChange={edited=>commit(value=>({...value,vocabulary:value.vocabulary.map(word=>edited.find(item=>item.id===word.id) ?? word)}))} onOpenImport={()=>navigate("import")} onUpdate={updateDictionaryCard}
          lexical={lexicalControls} membership={word=><CardMembership iconOnly data={sets} language="en" id={word.id} onApply={ids=>setMembership("en",word.id,ids)}/>}/>}/>}
      {hanziOpened && <HanziTrainer sets={sets} mode={hanziMode} setMode={setHanziMode} runId={hanziRun}
        onFilter={(mode,ids)=>applyFilter("zh",mode,ids)}
        onMembership={(id,ids)=>setMembership("zh",id,ids)}
        collectionSet={section==="sets" && currentSet?.language==="zh" ? currentSet.id : undefined}
        onExclude={section==="sets" && currentSet?.language==="zh" ? id=>exclude("zh",id) : undefined}
        onImportCards={importHanzi} header={section==="vocabulary" ? <BookHeading title="Словарь" language={dictionaryLanguage} onLanguage={setDictionaryLanguage}/> : undefined}
        onOpenImport={()=>{setImportLanguage("zh");navigate("import");}} native={store.settings.native} notebook={restoreNotebook(store.hanziNotebook,store.hanziLesson)}
        view={section==="hanzi" ? "lesson" : ((section==="vocabulary" && dictionaryLanguage==="zh") || (section==="sets" && currentSet?.language==="zh")) ? "collection" : null} onOpenCollection={()=>{setDictionaryLanguage("zh");navigate("vocabulary");}}
        onChange={(update,requirePersistence)=>commit(value=>{
          const original=restoreNotebook(value.hanziNotebook,value.hanziLesson);
          const oldProgress=value.hanziProgress ?? {};
          const {notebook,progress}=update(original,oldProgress);
          return notebook===original && progress===oldProgress ? value : {...value,hanziNotebook:notebook,hanziProgress:progress};
        },requirePersistence)}/>}
      {section==="flash" && <Flash start={startFlash} store={store}/>}
      {section==="settings" && <SettingsSelectGroup><PracticeSettings/>
        <SessionSettings value={store.settings} onChange={settings=>commit(value=>({...value,settings}))} available={available} onTopics={()=>setManageTopics(true)}/>
        <VoiceSettingsPanel target={store.settings.target}/>
        <HanziSettings associationMode={store.hanziNotebook?.associationMode} onAssociationMode={associationMode=>commit(value=>({
          ...value,hanziNotebook:{...restoreNotebook(value.hanziNotebook,value.hanziLesson),associationMode},
        }),true)} value={store.hanziNotebook?.testSettings} onChange={testSettings=>commit(value=>({
          ...value,hanziNotebook:{...restoreNotebook(value.hanziNotebook,value.hanziLesson),testSettings},
        }))}/>
        <button className="button" type="button" onClick={()=>setSyncOpen(true)}><SyncIcon status={syncStatus}/> Синхронизация</button>
      </SettingsSelectGroup>}
      {section==="settings" && manageTopics && <DialogueTopics topics={dialogueTopics} onClose={()=>setManageTopics(false)} onSave={saveTopics} onRemove={removeTopic}/>}
    </main>
    <footer className="mobile-footer sync-footer">
      <div className="sync-footer-leading">
        <div className="brand"><div className="brand-mark"><Languages size={20}/></div><strong>Lingua<span>Coach</span></strong></div>
        <button className="icon sync-trigger" type="button" aria-label="Открыть синхронизацию" onClick={()=>setSyncOpen(true)}><SyncIcon status={syncStatus}/></button>
      </div>
      <button className="icon" type="button" aria-label={themeLabel} onClick={toggleTheme}>{dark?<Sun size={20}/>:<Moon size={20}/>}</button>
    </footer>
    {syncOpen && <SyncDialog status={syncStatus} automatic={syncAutomatic} onAutomatic={changeSyncAutomatic}
      onSync={()=>void syncClient.current?.run()} onClose={()=>setSyncOpen(false)} data={syncData} onRestore={applySynced}/>}
  </div>;
}
