"use client";

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { History, Languages, Mic, Pause, Play, RotateCcw, Save, Square, Volume2, X } from "lucide-react";
import { defaultVoiceSettings, sessionLanguage, voiceLanguages, voiceSamples, voices, type Voice, type VoiceEntry, type VoiceSettings } from "../lib/voice-config";
import { VoiceService } from "../lib/voice-service";
import type { Settings } from "../lib/schema";

const historyKey="lingua-coach-voice-history";
const settingsKey="lingua-coach-voice-settings";

function readLocal<T>(key:string,fallback:T):T {
  try {return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;}
  catch {return fallback;}
}

type VoiceContextValue = {
  service:VoiceService; settings:VoiceSettings; history:VoiceEntry[]; storageError:boolean;
  setSettings:(settings:VoiceSettings)=>void; saveText:(text:string,language:string)=>void;
  setTranslation:(id:string,translation:NonNullable<VoiceEntry["translation"]>)=>void; deleteEntry:(id:string)=>void;
};
const VoiceContext=createContext<VoiceContextValue|null>(null);

export function VoiceProvider({children}:{children:React.ReactNode}) {
  const [service]=useState(()=>new VoiceService());
  const [settings,setSettings]=useState(defaultVoiceSettings);
  const [history,setHistory]=useState<VoiceEntry[]>([]);
  const historyRef=useRef<VoiceEntry[]>([]);
  const [storageError,setStorageError]=useState(false);
  useEffect(()=>{
    const saved=readLocal(settingsKey,defaultVoiceSettings);
    service.setVoice(saved.voice);service.setPlaybackSpeed(saved.speed);
    const stored=readLocal<VoiceEntry[]>(historyKey,[]);
    // Hydrate browser-only preferences after the server render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettings(saved);
    historyRef.current=Array.isArray(stored) ? stored : [];
    setHistory(historyRef.current);
    return ()=>service.dispose();
  },[service]);

  function persist(key:string,value:unknown) {
    try {localStorage.setItem(key,JSON.stringify(value));setStorageError(false);}
    catch {setStorageError(true);}
  }

  function updateSettings(value:VoiceSettings) {
    if (value.voice!==settings.voice) service.stopSpeech();
    service.setVoice(value.voice);service.setPlaybackSpeed(value.speed);
    setSettings(value);persist(settingsKey,value);
  }
  function updateHistory(entries:VoiceEntry[]) {
    historyRef.current=entries;setHistory(entries);persist(historyKey,entries);
  }
  function saveText(text:string,language:string) {
    const value=text.trim();
    if (!value) return;
    const existing=historyRef.current.find(entry=>entry.text===value && entry.language===language);
    const entry=existing ?? {id:crypto.randomUUID(),text:value,language,created:new Date().toISOString()};
    updateHistory([entry,...historyRef.current.filter(item=>item.id!==entry.id)].slice(0,100));
  }
  return <VoiceContext.Provider value={{service,settings,history,storageError,setSettings:updateSettings,saveText,
    setTranslation:(id,translation)=>updateHistory(historyRef.current.map(entry=>entry.id===id ? {...entry,translation} : entry)),
    deleteEntry:id=>updateHistory(historyRef.current.filter(entry=>entry.id!==id)),
  }}>{children}</VoiceContext.Provider>;
}

export function useVoice() {
  const context=useContext(VoiceContext);
  if (!context) throw new Error("VoiceProvider is required");
  return context;
}

export function useVoiceState() {
  const {service}=useVoice();
  return useSyncExternalStore(service.subscribe,service.getSnapshot,service.getServerSnapshot);
}

export function VoiceSettingsPanel({target}:{target:Settings["target"]}) {
  const {settings,setSettings}=useVoice();
  return <section className="surface voice-settings" aria-labelledby="voice-settings-title">
    <div className="section-heading"><div className="section-icon"><Mic size={19}/></div><div><h2 id="voice-settings-title">Голос</h2><p>Язык диктовки, голос и скорость озвучивания</p></div></div>
    <div className="settings-grid">
      <label className="field">Язык диктовки
        <select value={settings.language} onChange={event=>setSettings({...settings,language:event.target.value})}>
          <option value="auto">Определять автоматически</option>
          {Object.entries(voiceLanguages).map(([code,label])=><option key={code} value={code}>{label}</option>)}
        </select>
      </label>
      <label className="field">Голос
        <select value={settings.voice} onChange={event=>setSettings({...settings,voice:event.target.value as Voice})}>
          {Object.entries(voices).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label className="field">Скорость речи · {settings.speed}×
        <input type="range" min="0.5" max="2" step="0.1" value={settings.speed}
          onChange={event=>setSettings({...settings,speed:Number(event.target.value)})}/>
      </label>
    </div>
    <div className="voice-preview">
      <SpeechButtons id="settings-voice-preview" text={voiceSamples[target]} language={sessionLanguage(target)} preview/>
      <span className="voice-note">Выбор сохраняется в этом браузере. Облачные голоса синтезируются OpenAI.</span>
    </div>
  </section>;
}

export function SpeechButtons({id,text,language="auto",preview=false,label="Озвучить текст"}:{id:string;text:string;language?:string;preview?:boolean;label?:string}) {
  const {service}=useVoice();
  const {recording,playingId,lastPlayedId,playback}=useVoiceState();
  const active=playingId===id;
  const playing=active && playback==="playing";
  const paused=active && playback==="paused";
  const disabled=recording!=="idle" || !text.trim();
  const loading=active && playback==="loading";
  const actionLabel=playing ? "Пауза озвучивания" : paused ? "Продолжить озвучивание" : preview ? "Прослушать пример" : label;
  return <span className="speech-buttons">
    <button type="button" className={preview?"button":"icon"} aria-label={actionLabel} title={actionLabel}
      disabled={disabled || loading} onClick={()=>{
        if (playing) service.pauseSpeech();
        else if (paused) service.resumeSpeech();
        else void service.speakText(id,text,language);
      }}>
      {playing?<Pause size={15}/>:paused?<Play size={15}/>:<Volume2 size={16}/>}
      {preview && (loading ? "Готовим пример…" : actionLabel)}
    </button>
    {active && <button type="button" className="icon" aria-label="Остановить озвучивание" title="Стоп" onClick={()=>service.stopSpeech()}><Square size={14}/></button>}
    {lastPlayedId===id && <button type="button" className="icon" aria-label="Повторить озвучивание" title="Повторить" disabled={disabled}
      onClick={()=>id==="draft" || preview ? void service.speakText(id,text,language) : void service.repeatSpeech()}><RotateCcw size={14}/></button>}
    {active && playback==="loading" && <span className="sr-only" role="status">Готовим озвучивание…</span>}
  </span>;
}

export function SpokenText({id,text}:{id:string;text:string}) {
  const {playingId,word}=useVoiceState();
  if (playingId!==id || !word || word.start>=text.length) return text;
  return <>{text.slice(0,word.start)}<mark className="spoken-word">{text.slice(word.start,word.start+word.length)}</mark>{text.slice(word.start+word.length)}</>;
}

export function VoiceStatus() {
  const {service,storageError}=useVoice();
  const {error}=useVoiceState();
  if (!error && !storageError) return null;
  return <div className="notice danger voice-error" role="alert">{error || "Не удалось сохранить голосовую историю в браузере."}{error && <button type="button" className="icon" aria-label="Закрыть сообщение голосового модуля" onClick={()=>service.clearError()}><X size={15}/></button>}</div>;
}

export function DictationStatus() {
  const {service}=useVoice();
  const {recording,level}=useVoiceState();
  if (recording==="idle") return null;
  return <div className="dictation-status">
    {recording==="recording" && <span className="voice-wave" aria-hidden="true">{[0.4,0.7,1,0.7,0.4].map((factor,index)=><i key={index} style={{height:`${4+16*level*factor}px`}}/>)}</span>}
    <span role="status">{{starting:"Запрашиваем доступ…",recording:"Идёт запись",paused:"Запись на паузе",processing:"Распознаём запись…"}[recording]}</span>
    <span className="speech-buttons">
      {(recording==="recording" || recording==="paused") && <>
        <button type="button" className="icon" aria-label={recording==="recording"?"Приостановить запись":"Продолжить запись"} onClick={()=>recording==="recording" ? service.pauseRecording() : service.resumeRecording()}>{recording==="recording"?<Pause size={15}/>:<Play size={15}/>}</button>
        <button type="button" className="icon" aria-label="Завершить запись" onClick={()=>void service.stopRecording()}><Square size={15}/></button>
      </>}
      <button type="button" className="icon" aria-label="Отменить запись" onClick={()=>service.cancelRecording()}><X size={16}/></button>
    </span>
  </div>;
}

function VoiceHistoryItem({entry,targetLanguage,onUse}:{entry:VoiceEntry;targetLanguage:string;onUse:(text:string)=>void}) {
  const {service,setTranslation,deleteEntry}=useVoice();
  const [language,setLanguage]=useState(entry.translation?.language ?? targetLanguage);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  async function translate() {
    if (controller.current) return;
    const active=new AbortController();
    controller.current=active;
    setError("");setBusy(true);
    try { const translation=await service.translateText(entry.text,language,active.signal);if (!active.signal.aborted) setTranslation(entry.id,translation); }
    catch (error) {if (!active.signal.aborted) setError(error instanceof Error?error.message:"Не удалось перевести текст.");}
    finally {if (!active.signal.aborted) setBusy(false);controller.current=null;}
  }

  return <article className="voice-history-entry">
    <div className="voice-text">
      <p><SpokenText id={entry.id} text={entry.text}/></p>
      <SpeechButtons id={entry.id} text={entry.text} language={entry.language}/>
    </div>
    {entry.translation && <div className="voice-text voice-translation">
      <p lang={entry.translation.language}><SpokenText id={entry.id+"-translation"} text={entry.translation.text}/></p>
      <SpeechButtons id={entry.id+"-translation"} text={entry.translation.text} language={entry.translation.language}/>
    </div>}
    <div className="voice-history-actions">
      <button className="button" onClick={()=>onUse(entry.text)}>Вставить в ответ</button>
      <label className="field"><span className="sr-only">Язык перевода</span>
        <select value={language} onChange={event=>setLanguage(event.target.value)}>
          {Object.entries(voiceLanguages).map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <button className="button" disabled={busy} onClick={()=>void translate()}><Languages size={15}/>{busy?"Переводим…":"Перевести"}</button>
      <button className="icon" aria-label="Удалить из истории" onClick={()=>deleteEntry(entry.id)}><X size={16}/></button>
    </div>
    {error && <div className="notice danger" role="alert">{error}</div>}
  </article>;
}

export function VoiceHistory({targetLanguage,onUse}:{targetLanguage:string;onUse:(text:string)=>void}) {
  const {history}=useVoice();
  return <section className="surface">
    <div className="section-heading"><div className="section-icon"><History size={19}/></div><div><h2>Сохранённые тексты</h2><p>Записи и переводы из этого браузера</p></div></div>
    {history.length ? history.map(entry=><VoiceHistoryItem key={entry.id} entry={entry} targetLanguage={targetLanguage} onUse={onUse}/>)
      : <p className="voice-note">Завершите диктовку или сохраните текст кнопкой <Save size={15} aria-label="Сохранить в историю"/> возле поля ответа.</p>}
  </section>;
}
