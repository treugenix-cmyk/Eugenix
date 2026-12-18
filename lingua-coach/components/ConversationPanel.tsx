"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Copy, CircleAlert, LoaderCircle, Mic, Play, Sparkles, Square, X } from "lucide-react";
import { type Evaluation, type Message, type Settings } from "../lib/schema";
import { makeRequest, type PendingReply, type Session, type Target as TargetWord } from "../lib/session";
import { AIService, feedbackInTarget } from "../lib/ai-service";
import { sessionLanguage } from "../lib/voice-config";
import { DictationStatus, SpeechButtons, SpokenText, useVoice, useVoiceState } from "./VoiceControls";

export function ChatMessage({id,message,language,onFeedback,historyActions,translation,leadingAction}:{id:string;message:Message;language:string;onFeedback?:(message:Message)=>void;historyActions?:React.ReactNode;translation?:React.ReactNode;leadingAction?:React.ReactNode}) {
  const tutor = message.role === "tutor";
  const [copyStatus,setCopyStatus]=useState("");
  const copy=<button type="button" className="icon" aria-label="Копировать сообщение" title="Копировать сообщение"
    onClick={async ()=>{
      try {
        await navigator.clipboard.writeText(message.text);
        setCopyStatus("Скопировано");
      } catch {
        setCopyStatus("Не удалось скопировать сообщение");
      }
    }}><Copy size={17} aria-hidden="true"/></button>;
  const speech=<SpeechButtons id={id} text={message.text} language={language} compact stopOnRepeat={tutor}/>;
  return <div className={`message ${tutor ? "tutor" : "learner"}`}>
    <div className="bubble"><span className="sr-only">{tutor ? "Тьютор: " : "Ваш ответ: "}</span><SpokenText id={id} text={message.text}/></div>
    {translation}
    <div className="message-voice">
      {leadingAction}
      {historyActions ?? <>
      {tutor ? <>{copy}{speech}</> : <>{speech}{copy}</>}
      {!tutor && onFeedback && <button type="button" className="icon feedback-trigger" aria-label="Открыть AI Feedback"
        title="AI Feedback" onClick={()=>onFeedback(message)}><Sparkles size={17} aria-hidden="true"/></button>}
      </>}
    </div>
    <span className="sr-only" role="status">{copyStatus}</span>
  </div>;
}

export function MessageInput({value,onChange,onSend,disabled,busy}:{value:string;onChange:(value:string)=>void;onSend:()=>void;disabled:boolean;busy:boolean}) {
  const {service,settings,saveText}=useVoice();
  const {recording,canRetry}=useVoiceState();
  const autoSend=useRef(false);
  const textarea=useRef<HTMLTextAreaElement>(null);
  const listening=recording!=="idle";
  const canStop=recording==="recording" || recording==="paused";
  const micLabel=canStop ? "Остановить запись" : "Начать диктовку";
  useEffect(()=>()=>service.cancelRecording(),[service]);
  useLayoutEffect(()=>{
    const field=textarea.current;
    if (!field) return;
    const resize=()=>{
      field.style.height="auto";
      field.style.height=`${field.scrollHeight}px`;
    };
    resize();
    window.addEventListener("resize",resize);
    return ()=>window.removeEventListener("resize",resize);
  },[value]);

  function acceptTranscript(text:string,final:boolean) {
    if (!final) return;
    const separator=value && !/\s$/.test(value) ? " " : "";
    const answer=(value+separator+text).slice(0,4000);
    onChange(answer);
    saveText(text,settings.language);
    if (autoSend.current) {
      autoSend.current=false;
      onSend();
    }
  }

  function finishRecording(send:boolean) {
    if (!canStop || autoSend.current || service.getSnapshot().recording==="processing") return;
    autoSend.current=send;
    void service.stopRecording().finally(()=>{autoSend.current=false;});
  }

  return <form className="composer" onSubmit={event=>{
    event.preventDefault();
    if (disabled) return;
    if (settings.autoTutor) service.unlockAudio();
    if (canStop) finishRecording(true);
    else if (!listening && value.trim()) onSend();
  }}>
    <div className="input-box">
      <textarea ref={textarea} aria-label="Ваш ответ" maxLength={4000} rows={1} placeholder="Напишите свой ответ…" value={value}
        readOnly={disabled || listening} onChange={event=>onChange(event.target.value)}/>
      <div className="composer-actions">
        <button type="button" className={`icon mic-button${canStop ? " recording-stop" : ""}`} aria-label={micLabel} title={micLabel}
          disabled={disabled || (listening && !canStop)} onClick={()=>canStop ? finishRecording(false) : void service.startRecording(settings.language,acceptTranscript,{preview:false})}>
          {canStop ? <Square size={14} fill="currentColor" aria-hidden="true"/> : <Mic size={19} aria-hidden="true"/>}
        </button>
        <button className="send" type="submit" title="Отправить ответ" aria-label="Отправить ответ"
          disabled={disabled || (!canStop && (listening || !value.trim()))}>
          {busy || recording==="processing" ? <LoaderCircle className="spin" size={19} aria-hidden="true"/> : <ArrowUp size={19} aria-hidden="true"/>}
        </button>
      </div>
    </div>
    <DictationStatus/>
    {canRetry && !listening && <button type="button" className="text-button" disabled={disabled}
      onClick={()=>void service.retryTranscription(acceptTranscript)}>Повторить распознавание</button>}
  </form>;
}

const labels = {pending:"Не проверено",correct:"Использовано правильно",missing:"Пропущено",incorrect:"Проверьте контекст"};

export function VocabularyCard({target}:{target:TargetWord}) {
  return <li className={`word-card ${target.status}`}>
    <span className="word-term" title={target.word.term}>{target.word.term}</span>
    <span className="sr-only"> — {labels[target.status]}</span>
  </li>;
}

export function ActiveVocabularyPanel({session}:{session:Session}) {
  return <section className="vocabulary-panel" aria-label="Обязательные слова">
    <ul className="word-grid" aria-live="polite">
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

export function FeedbackModal({message,onClose,target}:{message:Message;onClose:()=>void;target:Settings["target"]}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const feedback = feedbackInTarget(message.feedback!,target);
  return <dialog className="modal" ref={dialog} onCancel={onClose} aria-labelledby="feedback-title">
    <div className="modal-heading"><h2 id="feedback-title"><Sparkles size={20}/> AI Feedback</h2><button className="icon" aria-label="Закрыть" onClick={onClose}><X size={20}/></button></div>
    <div className="feedback-body">
      <h3>Original answer</h3><p>{highlighted(message.text,feedback)}</p>
      <h3>Corrected answer</h3><p>{feedback.correctedAnswer || "—"}</p>
      <h3>Native speaker version</h3><p>{feedback.nativeSpeakerVersion || "—"}</p>
      {feedback.naturalnessScore > 0 && <p>Естественность речи · {feedback.naturalnessScore}/100</p>}
      <h3>Mistake analysis</h3>
      {feedback.mistakes.length===0 && <p>Ошибки не отмечены.</p>}
      {feedback.mistakes.map((item,index)=><div className="mistake" key={index}><strong>{item.type} · {item.severity==="error" ? "ошибка" : "рекомендация"}</strong><p>{item.original} → {item.correction}</p><p>{item.explanation}</p></div>)}
    </div>
  </dialog>;
}

function StreamingReply({reply}:{reply:PendingReply}) {
  const {service}=useVoice();
  const {tutorSpeechId}=useVoiceState();
  const speaking=tutorSpeechId===reply.id;
  return <div className="message tutor" aria-busy={!reply.failed}>
    {reply.text && <div className="bubble">{reply.text}</div>}
    {speaking && <button type="button" className="icon" aria-label="Остановить озвучивание" title="Остановить озвучивание"
      onClick={()=>service.stopTutorSpeech(reply.id)}><Square size={16}/></button>}
    {reply.failed && <p className="history-reply-error">Ответ не завершён.</p>}
  </div>;
}

export function ConversationPanel({session,draft,busy,error,pendingReply,onDraft,onSend,onSkip}:{session:Session;draft:string;busy:string;error:string;pendingReply:PendingReply|null;onDraft:(value:string)=>void;onSend:()=>void;onSkip:()=>void;}) {
  const scroll=useRef<HTMLDivElement>(null);
  const training=useRef<HTMLDivElement>(null);
  const {recording}=useVoiceState();
  const lastTutor=session.messages.findLastIndex(message=>message.role==="tutor");
  useEffect(()=>{
    const viewport=window.visualViewport;
    if (!viewport) return;
    const update=()=>training.current?.style.setProperty("--visible-height",`${viewport.height}px`);
    update();
    viewport.addEventListener("resize",update);
    return ()=>viewport.removeEventListener("resize",update);
  },[]);
  const [feedback,setFeedback]=useState<Message|null>(null);
  const [feedbackStatus,setFeedbackStatus]=useState("");
  const feedbackRequest=useRef<AbortController|null>(null);
  const feedbackCache=useRef(new Map<number,Evaluation>());
  useEffect(()=>()=>feedbackRequest.current?.abort(),[]);
  async function showFeedback(message:Message,index:number) {
    feedbackRequest.current?.abort();
    setFeedbackStatus("");
    const cached=message.feedback ?? feedbackCache.current.get(index);
    if (cached) {setFeedback({...message,feedback:cached});return;}
    const controller=new AbortController();
    feedbackRequest.current=controller;
    setFeedbackStatus("Готовим рекомендации…");
    try {
      const request=makeRequest(session.settings,session.topic,[],[],0,message.text);
      const result=await AIService.feedback(request,controller.signal);
      if (controller.signal.aborted) return;
      feedbackCache.current.set(index,result);
      setFeedback({...message,feedback:result});
      setFeedbackStatus("");
    } catch (error) {
      if (!controller.signal.aborted) setFeedbackStatus(error instanceof Error ? error.message : "Не удалось получить рекомендации.");
    }
  }
  const pinned=useRef(true);
  const pending=pendingReply?.id===`${session.id}-${session.messages.length+1}` ? pendingReply : null;
  useLayoutEffect(()=>{
    const element=scroll.current;
    if (element && pinned.current) element.scrollTop=element.scrollHeight;
  },[session.messages.length,pending?.text,pending?.failed,busy]);
  return <div className="training" ref={training}>
    <section className="conversation" aria-label="Диалог">
      <div className="chat-scroll" ref={scroll} onScroll={event=>{
        const element=event.currentTarget;
        pinned.current=element.scrollHeight-element.scrollTop-element.clientHeight<70;
      }}>
        <div className="messages" aria-live="polite">
          {session.messages.map((message,index)=><ChatMessage key={index} id={`${session.id}-${index}`}
            message={message} language={message.role==="tutor" ? sessionLanguage(session.settings.target) : "auto"}
            onFeedback={item=>void showFeedback(item,index)}
            leadingAction={index===lastTutor && session.phase==="answer" && <button type="button" className="icon skip-task"
              aria-label="Пропустить задание" title="Пропустить задание" disabled={!!busy || recording!=="idle"} onClick={onSkip}>
              <Play size={16} aria-hidden="true"/>
            </button>}/>)}
          {pending && <>
            <ChatMessage id={pending.id+"-draft"} message={{role:"learner",text:pending.answer}} language="auto"/>
            <StreamingReply reply={pending}/>
          </>}
          {busy && !pending?.text && <div className="loading" role="status"><LoaderCircle size={16} className="spin"/>{busy}</div>}
        </div>
      </div>
      <div className="chat-controls">
        {feedbackStatus && <div role="status">{feedbackStatus}</div>}
        {(error || pending?.failed) && <div className="notice danger" role="alert"><CircleAlert size={17}/>{error || "Ответ не завершён."}
          {pending?.failed && <button type="button" className="text-button" onClick={()=>{onDraft(pending.answer);onSend();}}>Повторить запрос</button>}
        </div>}
        {session.phase==="answer" && <MessageInput value={draft} onChange={onDraft} onSend={onSend} disabled={!!busy} busy={!!busy}/>}
        {session.phase==="finished" && <div className="finished"><span>Сессия завершена · Выполнено {session.completed} · Пропущено {session.skipped}</span></div>}
      </div>
    </section>
    <ActiveVocabularyPanel session={session}/>
    {feedback && <FeedbackModal message={feedback} target={session.settings.target} onClose={()=>setFeedback(null)}/>}
  </div>;
}
