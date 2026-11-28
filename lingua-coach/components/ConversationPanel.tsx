"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, Check, ChevronDown, CircleAlert, CornerDownLeft, LoaderCircle, Mic, Save, Send, SkipForward, Sparkles, X } from "lucide-react";
import type { Evaluation, Message } from "../lib/schema";
import type { Session, Target as TargetWord } from "../lib/session";
import { sessionLanguage } from "../lib/voice-config";
import { DictationStatus, SpeechButtons, SpokenText, useVoice, useVoiceState } from "./VoiceControls";

export function ChatMessage({id,message,language,onFeedback}:{id:string;message:Message;language:string;onFeedback:(message:Message)=>void}) {
  const {saveText}=useVoice();
  const tutor = message.role === "tutor";
  return <div className={`message ${tutor ? "tutor" : "learner"}`}>
    {tutor && <div className="avatar"><Sparkles size={18}/></div>}
    <div className="message-content">
      <div className="message-meta">{tutor ? "AI Tutor" : "Вы"}{tutor && <span>Собеседник</span>}</div>
      <div className="bubble"><SpokenText id={id} text={message.text}/></div>
      <div className="message-voice">
        <SpeechButtons id={id} text={message.text} language={language}/>
        <button type="button" className="icon" aria-label="Сохранить сообщение в историю" title="Сохранить сообщение в историю" onClick={()=>saveText(message.text,language)}><Save size={14}/></button>
      </div>
      {message.feedback && <button className="feedback-link" onClick={()=>onFeedback(message)}><Sparkles size={14}/> AI Feedback <ChevronDown size={14}/></button>}
    </div>
  </div>;
}

export function MessageInput({value,onChange,onSend,disabled,busy}:{value:string;onChange:(value:string)=>void;onSend:()=>void;disabled:boolean;busy:boolean}) {
  const {service,settings,saveText}=useVoice();
  const {recording}=useVoiceState();
  const [preview,setPreview]=useState("");
  const listening=recording!=="idle";
  const combine=(text:string)=>[value.trim(),text].filter(Boolean).join(" ").slice(0,4000);
  useEffect(()=>()=>service.cancelRecording(),[service]);

  function record() {
    setPreview("");
    void service.startRecording(settings.language,(text,final)=>{
      setPreview(text);
      if (final) {
        onChange(combine(text));
        saveText(text,settings.language);
      }
    });
  }

  return <form className="composer" onSubmit={event=>{event.preventDefault();if (!listening && !disabled) onSend();}}>
    <div className="input-box">
      <textarea aria-label="Ваш ответ" maxLength={4000} rows={2} placeholder="Напишите свой ответ…" value={listening && preview ? combine(preview) : value} disabled={disabled} readOnly={listening}
        onChange={event=>onChange(event.target.value)} onKeyDown={event=>{
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {event.preventDefault();if (!listening && !disabled) onSend();}
        }}/>
      <button type="button" className="icon mic-button" aria-label="Начать диктовку" title="Микрофон"
        disabled={disabled || listening} onClick={record}><Mic size={19}/></button>
      <button className="send" type="submit" title="Отправить ответ" aria-label="Отправить ответ" disabled={disabled || listening || !value.trim()}>{busy ? <LoaderCircle className="spin" size={19}/> : <Send size={19}/>}</button>
    </div>
    <DictationStatus/>
    <div className="composer-voice-tools">
      <div className="keyboard"><span><CornerDownLeft size={13}/> Enter — отправить</span><span>Shift + Enter — новая строка</span></div>
      <SpeechButtons id="draft" text={value}/>
      <button type="button" className="icon" title="Сохранить ответ в историю" aria-label="Сохранить ответ в историю"
        disabled={listening || !value.trim()} onClick={()=>saveText(value,"auto")}><Save size={15}/></button>
    </div>
  </form>;
}

const labels = {pending:"Не проверено",correct:"Засчитано",missing:"Пропущено",incorrect:"Проверьте контекст"};

export function VocabularyCard({target}:{target:TargetWord}) {
  return <li className={`word-card ${target.status}`}>
    <span className="word-term">{target.word.term}</span>
    <span className="sr-only"> — {labels[target.status]}</span>
  </li>;
}

export function ActiveVocabularyPanel({session}:{session:Session}) {
  return <section className="vocabulary-panel" aria-label="Обязательные слова">
    <ul className="word-grid" aria-live="polite" style={{"--columns":Math.min(session.targets.length,3)} as React.CSSProperties}>
      {session.targets.map(target=><VocabularyCard key={target.word.id} target={target}/>)}
    </ul>
  </section>;
}

function highlighted(text:string, feedback:Evaluation) {
  const ranges = feedback.mistakes.filter(item=>item.severity==="error" && item.original).map(item=>({start:text.indexOf(item.original),length:item.original.length})).filter(item=>item.start>=0).sort((a,b)=>a.start-b.start);
  let position=0;
  const result:React.ReactNode[]=[];
  for (const range of ranges) {
    if (range.start<position) continue;
    result.push(text.slice(position,range.start),<mark key={range.start}>{text.slice(range.start,range.start+range.length)}</mark>);
    position=range.start+range.length;
  }
  return [...result,text.slice(position)];
}

export function FeedbackModal({message,onClose}:{message:Message;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const feedback = message.feedback!;
  return <dialog className="modal" ref={dialog} onCancel={onClose} aria-labelledby="feedback-title">
    <div className="modal-heading"><h2 id="feedback-title"><Sparkles size={20}/> AI Feedback</h2><button className="icon" aria-label="Закрыть" onClick={onClose}><X size={20}/></button></div>
    <div className="feedback-body">
      <h3>Original answer</h3><p>{highlighted(message.text,feedback)}</p>
      <h3>Corrected answer</h3><p>{feedback.correctedAnswer || message.text}</p>
      <h3>Native speaker version</h3><p>{feedback.nativeSpeakerVersion || message.text}</p>
      {feedback.naturalnessScore > 0 && <p>Естественность речи · {feedback.naturalnessScore}/100</p>}
      <h3>Mistake analysis</h3>
      {feedback.mistakes.length===0 && <p>Ошибки не отмечены.</p>}
      {feedback.mistakes.map((item,index)=><div className="mistake" key={index}><strong>{item.type} · {item.severity==="error" ? "ошибка" : "рекомендация"}</strong><p>{item.original} → {item.correction}</p><p>{item.explanation}</p></div>)}
    </div>
  </dialog>;
}

export function ConversationPanel({session,draft,busy,error,onDraft,onSend,onNext,onSkip,onNew}:{session:Session;draft:string;busy:string;error:string;onDraft:(value:string)=>void;onSend:()=>void;onNext:()=>void;onSkip:()=>void;onNew:()=>void}) {
  const scroll=useRef<HTMLDivElement>(null);
  const [feedback,setFeedback]=useState<Message|null>(null);
  useEffect(()=>{const element=scroll.current;if (element) element.scrollTop=element.scrollHeight;},[session.messages.length,busy]);
  const {recording}=useVoiceState();
  const missing = session.targets.filter(item=>item.status==="missing" || item.status==="incorrect");
  const item = Math.min(session.settings.tasks,session.completed + session.skipped + (session.phase==="answer" ? 1 : 0));
  return <div className="training">
    <section className="conversation" aria-label="Диалог">
      <div className="conversation-header">
        <details className="conversation-topic">
          <summary><span>Тема разговора — </span><strong className="topic-name">{session.topic}</strong></summary>
          <p>{session.topic}</p>
        </details>
      </div>
      <div className="chat-scroll" ref={scroll}>
        <div className="task-divider"><span>Задание {item} из {session.settings.tasks}</span></div>
        <div className="messages" aria-live="polite">
          {session.messages.map((message,index)=><ChatMessage key={index} id={`${session.id}-${index}`} message={message} language={message.role==="tutor" ? sessionLanguage(session.settings.target) : "auto"} onFeedback={setFeedback}/>)}
          {busy && <div className="loading" role="status"><LoaderCircle size={16} className="spin"/>{busy}</div>}
        </div>
      </div>
      <div className="chat-controls">
        {error && <div className="notice danger" role="alert"><CircleAlert size={17}/>{error}</div>}
        {session.phase==="answer" && missing.length>0 && <div className="notice danger" role="status"><CircleAlert size={17}/><span><strong>Зачтено {session.targets.filter(item=>item.status==="correct").length} из {session.targets.length}.</strong> Осталось: {missing.map(item=>item.word.term).join(", ")}.</span></div>}
        {session.phase==="answer" && <>
          <div className="chat-actions"><button className="text-button" disabled={!!busy || recording!=="idle"} onClick={onSkip}><SkipForward size={15}/> Пропустить задание</button></div>
          <MessageInput value={draft} onChange={onDraft} onSend={onSend} disabled={!!busy} busy={!!busy}/>
        </>}
        {session.phase==="passed" && <button className="button success" disabled={!!busy} onClick={onNext}><Check size={18}/> Слова использованы — продолжить</button>}
        {session.phase==="next" && <button className="button" disabled={!!busy} onClick={onNext}><ArrowDown size={17}/> Продолжить сессию</button>}
        {session.phase==="finished" && <div className="finished"><span>Сессия завершена · Выполнено {session.completed} · Пропущено {session.skipped}</span><button className="button" onClick={onNew}>Новая сессия</button></div>}
      </div>
    </section>
    <ActiveVocabularyPanel session={session}/>
    {feedback && <FeedbackModal message={feedback} onClose={()=>setFeedback(null)}/>}
  </div>;
}
