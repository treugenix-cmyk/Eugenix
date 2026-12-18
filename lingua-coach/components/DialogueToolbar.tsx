"use client";
import {useRef,useState,type ReactNode} from "react";
import {Check,ChevronDown,Pause,Play,Plus,Square} from "lucide-react";
import {RANDOM_TOPIC,topicTitle,type DialogueTopic} from "../lib/dialogue-topics";
import {topicLabel,type Settings} from "../lib/schema";
import {TopicEditor} from "./DialogueTopics";

export function DialogueToolbar({settings,topic,busy,onChoose,onPlay,picker,topics,onAdd,state}:{settings:Settings;topic:string;busy:boolean;onChoose:(id:string)=>void;onPlay:()=>void;
  picker:ReactNode;topics:DialogueTopic[];onAdd:(title:string)=>void;state:"idle"|"active"|"paused"}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [adding,setAdding]=useState(false);
  const choices=[{id:RANDOM_TOPIC,title:topicLabel(RANDOM_TOPIC,settings.target)},...topics.map(item=>({id:item.id,title:topicTitle(item,settings.target)}))];
  const title=choices.find(item=>item.id===topic)?.title ?? choices[0].title;
  const Icon=state==="active" ? Square : state==="paused" ? Pause : Play;
  const label=state==="active" ? "Завершить диалог" : state==="paused" ? "Возобновить диалог" : "Запустить диалог";
  return <div className="conversation-header dialogue-toolbar">
    <button type="button" className="dialogue-topic-button" aria-label="Выбрать тему" aria-haspopup="dialog" disabled={busy} onClick={()=>dialog.current?.showModal()}>
      <strong className="topic-name" title={title}>{title}</strong><ChevronDown size={25}/>
    </button>
    <button type="button" className="icon dialogue-play" aria-label={label} disabled={busy && state!=="active"} onClick={onPlay}><Icon size={24} fill="currentColor"/></button>
    {picker}
    <dialog ref={dialog} className="topic-dialog" aria-label="Темы разговора" onClick={event=>{if(event.target===event.currentTarget) dialog.current?.close();}}>
      <div className="dialogue-topic-sets"><button className="button exercise-secondary" onClick={()=>setAdding(true)}><Plus size={16}/>Добавить</button>{picker}</div>
      <div className="topic-options">{choices.map(item=><button type="button" key={item.id} aria-current={item.id===topic}
        onClick={()=>{dialog.current?.close();onChoose(item.id);}}>{item.title}{item.id===topic && <Check size={14}/>}</button>)}</div>
    </dialog>
    {adding && <TopicEditor editor={{kind:"add"}} topics={topics} onClose={()=>setAdding(false)} onSave={titles=>{
      setAdding(false);dialog.current?.close();onAdd(titles[0]);
    }}/>}
  </div>;
}
