"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BookOpen, ChartNoAxesColumnIncreasing, FileUp, FlaskConical, History, Languages, MessageCircle, MoreHorizontal, Moon, Plus, Settings2, Sparkles, Sun } from "lucide-react";
import { AIService, submitAnswer } from "../lib/ai-service";
import { settingsSchema } from "../lib/schema";
import { advanceTask, begin, finish, initialStore, makeRequest, nextWords, prepareSession, skipTask, type Store } from "../lib/session";
import { StorageService } from "../lib/storage";
import { ConversationPanel } from "./ConversationPanel";
import { SessionSettings } from "./SessionSettings";
import { StatisticsDashboard } from "./StatisticsDashboard";
import { VocabularyManager } from "./VocabularyManager";
import { VocabularyImport } from "./VocabularyImport";
import { applyWordTranslation, normalize } from "../lib/vocabulary";
import type { DictionaryTranslation, Settings, Word } from "../lib/schema";
import { sessionLanguage } from "../lib/voice-config";
import { VoiceHistory, VoiceProvider, VoiceSettingsPanel, VoiceStatus, useVoice } from "./VoiceControls";

const sections = [
  {id:"conversation",name:"Диалог",icon:MessageCircle,description:"Практикуйтесь в живом диалоге и переводите знакомые слова в активный словарь."},
  {id:"vocabulary",name:"Словарь",icon:BookOpen,description:"Соберите слова и выражения, которые хотите использовать в разговоре."},
  {id:"import",name:"Импорт",icon:FileUp,description:"Загрузите файл со словами или вставьте список."},
  {id:"statistics",name:"Статистика",icon:ChartNoAxesColumnIncreasing,description:"Следите за прогрессом и возвращайтесь к сложным словам."},
  {id:"history",name:"История",icon:History,description:"Прослушивайте сохранённые тексты и переводите их."},
  {id:"settings",name:"Настройки",icon:Settings2,description:"Выберите язык, уровень и темп тренировки."},
] as const;
type Section = typeof sections[number]["id"];

const serverStore = initialStore();
let browserStore: Store | undefined;
const subscribers = new Set<()=>void>();
const subscribe = (listener:()=>void) => {
  subscribers.add(listener);
  return ()=>{subscribers.delete(listener);};
};
const getStore = () => browserStore ??= StorageService.load();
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
  const {service}=useVoice();
  const store=useSyncExternalStore(subscribe,getStore,getServerStore);
  const [keyboardOpen,setKeyboardOpen]=useState(false);
  const mobileMore=useRef<HTMLDetailsElement>(null);
  const [section,setSection]=useState<Section>("conversation");
  const [dictionaryLanguage,setDictionaryLanguage]=useState<Settings["target"]>();
  const [available,setAvailable]=useState(false);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [autoBlocked,setAutoBlocked]=useState(false);
  const [storageWarning,setStorageWarning]=useState(false);
  const locked=useRef(false);
  const session=store.session;
  const tab=sections.find(item=>item.id===section)!;

  useEffect(()=>{
    const signal=AbortSignal.timeout(5000);
    fetch("/api/tutor",{cache:"no-store",signal}).then(response=>response.json()).then(data=>setAvailable(data.available===true)).catch(()=>{});
  },[]);

  const commit=useCallback((update:(previous:Store)=>Store)=>{
    browserStore=update(getStore());
    setStorageWarning(!StorageService.save(browserStore));
    subscribers.forEach(listener=>listener());
  },[]);

  useEffect(()=>{
    const viewport=window.visualViewport;
    if (!viewport) return;
    const sync=()=>setKeyboardOpen(window.innerHeight-viewport.height>120 &&
      Boolean(document.activeElement?.matches("textarea,input:not([type=button]):not([type=range]),[contenteditable=true]")));
    viewport.addEventListener("resize",sync);
    window.addEventListener("focusin",sync);
    window.addEventListener("focusout",sync);
    return ()=>{
      viewport.removeEventListener("resize",sync);
      window.removeEventListener("focusin",sync);
      window.removeEventListener("focusout",sync);
    };
  },[]);

  function navigate(next:Section) {
    if (mobileMore.current) mobileMore.current.open=false;
    service.cancelRecording();service.stopSpeech();setSection(next);setError("");
    window.scrollTo(0,0);
  }

  const run=useCallback(async (label:string,action:()=>Promise<void>)=>{
    if (locked.current) return;
    locked.current=true;setBusy(label);setError("");
    try {await action();}
    catch (error) {setError(describeError(error));setAutoBlocked(true);}
    finally {locked.current=false;setBusy("");}
  },[]);

  const next = useCallback(async ()=>{
    const previous=getStore();
    const current=previous.session;
    if (!current || !["passed","next"].includes(current.phase)) return;
    await run("Готовим следующий вопрос…",async ()=>{
      if (current.completed+current.skipped >= current.settings.tasks) {commit(finish);return;}
      const words=nextWords(previous);
      if (words.length!==current.settings.words) throw new Error("Для продолжения добавьте слова нужного языка в словарь.");
      const question=await AIService.question(makeRequest(current.settings,current.topic,words,current.messages,current.completed+current.skipped));
      commit(value=>advanceTask(value,words,question));
    });
  },[commit,run]);

  useEffect(()=>{
    if (!session || session.settings.advance!=="Автоматический" || !["passed","next"].includes(session.phase) || autoBlocked || busy) return;
    const timer=window.setTimeout(()=>void next(),900);
    return ()=>window.clearTimeout(timer);
  },[session,autoBlocked,busy,next]);

  function submit() {
    const current=getStore();
    const active=current.session;
    const answer=current.draft.trim();
    if (!answer || !active || active.phase!=="answer") return;
    void run("Проверяем ответ…",async ()=>{
      const pending=active.targets.filter(target=>target.status!=="correct").map(target=>target.word);
      const request=makeRequest(active.settings,active.topic,pending,active.messages,active.completed+active.skipped,answer);
      await submitAnswer({...request,answer},commit);
      setAutoBlocked(false);
    });
  }
  function start() {
    const current=getStore();
    void run("Готовим сессию…",async ()=>{
      const parsed=settingsSchema.safeParse(current.settings);
      if (!parsed.success) throw new Error("Проверьте параметры сессии. Допустимо от 1 до 50 заданий.");
      const settings=parsed.data;
      if (settings.mode==="demo" && settings.target!=="English") throw new Error("Для практики этого языка выберите OpenAI и добавьте слова в словарь.");
      const plan=prepareSession(settings,current.vocabulary,current.stats);
      if (plan.words.length!==settings.words) throw new Error(`Добавьте в словарь минимум ${settings.words} слов для выбранного языка.`);
      const question=await AIService.question(makeRequest(settings,plan.topic,plan.words,[],0));
      commit(value=>{
        const old=value.session;
        const hasActivity=old && (old.skipped>0 || old.messages.some(item=>item.role==="learner"));
        return begin(hasActivity ? finish(value) : value,settings,plan.words,question);
      });
      setAutoBlocked(false);
      navigate("conversation");
    });
  }
  function skip() {
    if (locked.current) return;
    setError("");
    commit(skipTask);
    void next();
  }

  function addImportedWords(candidates:Word[]) {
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
      return added.length ? {...previous,vocabulary:[...previous.vocabulary,...added]} : previous;
    });
    return count;
  }

  function updateDictionaryTranslation(original:Word,translation:DictionaryTranslation) {
    let applied=false;
    commit(previous=>{
      const vocabulary=applyWordTranslation(previous.vocabulary,original,translation);
      applied=vocabulary!==previous.vocabulary;
      return applied ? {...previous,vocabulary} : previous;
    });
    return applied;
  }

  const dark=store.theme==="dark";
  const toggleTheme=()=>commit(value=>({...value,theme:dark?"light":"dark"}));
  const themeLabel=dark?"Включить светлую тему":"Включить тёмную тему";
  return <div className="app-shell" data-theme={store.theme} data-keyboard={keyboardOpen?"open":undefined}>
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Languages size={23}/></div><div><strong>Lingua<span>Coach</span></strong><small>ЯЗЫКОВОЙ ТРЕНАЖЁР</small></div></div>
      <nav aria-label="Основная навигация">
        <div className="nav-caption">ПРОСТРАНСТВО</div>
        {sections.map(({id,name,icon:Icon})=><button type="button" key={id} className={`nav-item ${section===id?"selected":""}`} aria-current={section===id?"page":undefined} onClick={()=>navigate(id)}><Icon size={19}/><span>{name}</span></button>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="mode-card"><div><FlaskConical size={17}/><strong>{session?.settings.mode==="ai"?"OpenAI":"Деморежим"}</strong></div><p>{session?.settings.mode==="ai"?"Живой диалог и подробный анализ ответа.":"Готовые вопросы и упрощённая проверка слов."}</p></div>
        <button className="nav-item theme-button" aria-label={themeLabel} onClick={toggleTheme}>{dark?<Sun size={18}/>:<Moon size={18}/>}<span>{dark?"Светлая тема":"Тёмная тема"}</span></button>
      </div>
    </aside>
    <header className="mobile-header">
      <div className="brand"><div className="brand-mark"><Languages size={20}/></div><strong>Lingua<span>Coach</span></strong></div>
      <button className="icon" type="button" aria-label={themeLabel} onClick={toggleTheme}>{dark?<Sun size={20}/>:<Moon size={20}/>}</button>
    </header>
    <nav className="mobile-nav" aria-label="Мобильная навигация"
      onKeyDown={event=>{if(event.key==="Escape" && mobileMore.current?.open) {
        mobileMore.current.open=false;mobileMore.current.querySelector("summary")?.focus();
      }}}>
      {sections.slice(0,3).map(({id,name,icon:Icon})=><button key={id} type="button" className="mobile-tab"
        aria-current={section===id?"page":undefined} onClick={()=>navigate(id)}><Icon size={21}/><span>{name}</span></button>)}
      <details ref={mobileMore} className="mobile-more">
        <summary className="mobile-tab" data-current={sections.slice(3).some(item=>item.id===section)}><MoreHorizontal size={22}/><span>Ещё</span></summary>
        <div className="mobile-more-menu">
          {sections.slice(3).map(({id,name,icon:Icon})=><button type="button" key={id} className="nav-item"
            aria-current={section===id?"page":undefined} onClick={()=>navigate(id)}><Icon size={18}/><span>{name}</span></button>)}
        </div>
      </details>
    </nav>
    <main className={`workspace ${section==="conversation"?"conversation-page":""}`}>
      <header className="page-header">
        <div className="breadcrumb"><Sparkles size={15}/><span>Тренировка</span><i/> <span>{tab.name}</span></div>
        <div className="page-heading">
          <div><h1>{section==="conversation"?"Тренировка диалога":tab.name}</h1><p>{tab.description}</p></div>
          {section==="conversation" && <button className="button new-session" disabled={!!busy} onClick={()=>navigate("settings")}><Plus size={17}/> Новая сессия</button>}
        </div>
        {storageWarning && <div className="notice danger" role="alert">Хранилище браузера недоступно или заполнено. Последние изменения могут потеряться после обновления.</div>}
      </header>
      <VoiceStatus/>
      {section==="history" && <VoiceHistory targetLanguage={sessionLanguage(store.settings.native)} onUse={text=>{
        commit(value=>({...value,draft:text.slice(0,4000)}));
        navigate("conversation");
      }}/>}
      {section==="conversation" && (session ? <ConversationPanel key={session.id} session={session} draft={store.draft} busy={busy} error={error} onDraft={draft=>commit(value=>({...value,draft}))} onSend={submit} onNext={()=>void next()} onSkip={skip} onNew={()=>navigate("settings")}/> : <button className="button primary" onClick={()=>navigate("settings")}>Настроить первую сессию</button>)}
      {section==="vocabulary" && <VocabularyManager words={store.vocabulary} stats={store.stats} language={dictionaryLanguage ?? store.settings.target} targetLanguage={store.settings.target}
        onChange={vocabulary=>commit(value=>({...value,vocabulary}))} onOpenImport={()=>navigate("import")} onTranslate={updateDictionaryTranslation}/>}
      {section==="import" && <VocabularyImport words={store.vocabulary} defaultLanguage={store.settings.target}
        onImport={addImportedWords} onOpenVocabulary={language=>{setDictionaryLanguage(language);navigate("vocabulary");}}/>}
      {section==="statistics" && <StatisticsDashboard store={store}/>}
      {section==="settings" && <><SessionSettings value={store.settings} onChange={settings=>commit(value=>({...value,settings}))} onStart={start} available={available} busy={busy} error={error}/><VoiceSettingsPanel target={store.settings.target}/></>}
    </main>
  </div>;
}
