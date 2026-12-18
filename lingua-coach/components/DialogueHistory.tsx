"use client";

import {topicLabel} from "../lib/schema";

import { useEffect, useRef, useState } from "react";
import { Languages, LoaderCircle, Sparkles } from "lucide-react";
import { AIService } from "../lib/ai-service";
import { updateHistoryMessage, type HistoryMessage, type SavedDialogue } from "../lib/dialog-history";
import { makeRequest, type Store } from "../lib/session";
import type { Message } from "../lib/schema";
import { sessionLanguage } from "../lib/voice-config";
import { ChatMessage, FeedbackModal } from "./ConversationPanel";
import { SpeechButtons, SpokenText, useVoice } from "./VoiceControls";

type Commit = (update:(store:Store)=>Store)=>void;

function HistoryReply({dialogue,message,index,native,commit,onFeedback}:{
  dialogue:SavedDialogue; message:HistoryMessage; index:number; native:Store["settings"]["native"];
  commit:Commit; onFeedback:(message:Message)=>void;
}) {
  const {service}=useVoice();
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);

  const tutor=message.role==="tutor";
  const target=sessionLanguage(native);
  const cached=message.translations?.[target];

  async function act() {
    if (request.current) return;
    setError("");
    if (tutor && (open || cached)) {
      setOpen(!open);
      return;
    }
    if (!tutor && message.feedback) {
      onFeedback(message);
      return;
    }
    const controller=new AbortController();
    request.current=controller;
    setBusy(true);
    try {
      if (tutor) {
        const result=await service.translateText(message.text,target,controller.signal);
        if (controller.signal.aborted) return;
        commit(store=>updateHistoryMessage(store,dialogue.id,message.id,item=>({
          ...item,translations:{...item.translations,[target]:result.text},
        })));
        setOpen(true);
      } else {
        const input=makeRequest({...dialogue.settings,native,mode:"ai"},dialogue.topic,dialogue.words,dialogue.messages.slice(0,index),0,message.text);
        const feedback=await AIService.feedback(input,controller.signal);
        if (controller.signal.aborted) return;
        commit(store=>updateHistoryMessage(store,dialogue.id,message.id,item=>({...item,feedback})));
        onFeedback({...message,feedback});
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Не удалось обработать реплику.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      request.current=null;
    }
  }

  const label=tutor ? open ? "Скрыть перевод реплики" : "Перевести реплику" : "Открыть AI Feedback";
  const action=<button type="button" className="icon" title={label} aria-label={label} aria-expanded={tutor ? open : undefined}
    disabled={busy} onClick={()=>void act()}>
    {busy ? <LoaderCircle size={16} className="spin" aria-hidden="true"/> : tutor ? <Languages size={16} aria-hidden="true"/> : <Sparkles size={16} aria-hidden="true"/>}
  </button>;
  const speech=<SpeechButtons id={message.id} text={message.text} language={tutor ? sessionLanguage(dialogue.settings.target) : "auto"} compact stopOnRepeat/>;
  return <ChatMessage id={message.id} message={message} language="auto"
    translation={<>{open && cached && <p className="history-translation" lang={target}>{cached}</p>}
      {error && <p className="history-reply-error" role="alert">{error}</p>}</>}
    historyActions={tutor ? <>{action}{speech}</> : <>{speech}{action}</>}/>;
}

const dateFormat=new Intl.DateTimeFormat("ru-RU",{day:"2-digit",month:"2-digit",year:"numeric"});
const timeFormat=new Intl.DateTimeFormat("ru-RU",{hour:"2-digit",minute:"2-digit"});

export function DialogueHistory({store,commit}:{store:Store;commit:Commit}) {
  const {history,service}=useVoice();
  const [selected,setSelected]=useState("");
  const [feedback,setFeedback]=useState<Message|null>(null);
  const dialogues=[...(store.dialogues ?? [])].sort((a,b)=>Date.parse(b.started)-Date.parse(a.started));
  const active=dialogues.find(dialogue=>dialogue.id===selected) ?? dialogues[0];
  const dates=dialogues.map(dialogue=>dateFormat.format(new Date(dialogue.started)));
  return <section className="dialogue-history" aria-label="История диалогов">
    <header className="history-header">
      <h1>История</h1>
      {active && <select aria-label="Сохранённый диалог" value={active.id} onChange={event=>{
        service.stopSpeech();setSelected(event.target.value);window.scrollTo(0,0);
      }}>
        {dialogues.map((dialogue,index)=>{
          const date=dates[index];
          const time=dates.indexOf(date)!==dates.lastIndexOf(date) ? ` · ${timeFormat.format(new Date(dialogue.started))}` : "";
          return <option key={dialogue.id} value={dialogue.id}>{dialogue.title===dialogue.topic ? topicLabel(dialogue.topic,dialogue.settings.target) : dialogue.title} — {date}{time}</option>;
        })}
      </select>}
    </header>
    {active ? <div className="messages" key={active.id}>
      {active.messages.map((message,index)=><HistoryReply key={`${message.id}-${store.settings.native}`} dialogue={active} message={message}
        index={index} native={store.settings.native} commit={commit} onFeedback={setFeedback}/>)}
    </div> : <p className="history-empty">История диалогов пока пуста</p>}
    {history.length>0 && <details className="history-legacy">
      <summary>Ранее сохранённые записи</summary>
      {history.map(entry=><div key={entry.id} className="history-legacy-entry">
        <p><SpokenText id={entry.id} text={entry.text}/></p>
        <SpeechButtons id={entry.id} text={entry.text} language={entry.language} compact stopOnRepeat/>
        {entry.translation && <>
          <p className="history-translation" lang={entry.translation.language}>{entry.translation.text}</p>
          <SpeechButtons id={entry.id+"-translation"} text={entry.translation.text} language={entry.translation.language} compact stopOnRepeat/>
        </>}
      </div>)}
    </details>}
    {feedback && <FeedbackModal message={feedback} target={active?.settings.target ?? store.settings.target} onClose={()=>setFeedback(null)}/>}
  </section>;
}
