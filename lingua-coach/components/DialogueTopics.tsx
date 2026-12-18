"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {FileUp,Pencil,Plus,Trash2,X} from "lucide-react";
import {importDialogueTopics,type DialogueTopic} from "../lib/dialogue-topics";

type Editor={kind:"add"|"edit"|"import";topic?:DialogueTopic};
export function TopicEditor({editor,topics,onClose,onSave}:{editor:Editor;topics:DialogueTopic[];onClose:()=>void;onSave:(titles:string[],id?:string)=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [text,setText]=useState(editor.topic?.title ?? "");
  const importing=editor.kind==="import";
  const title=importing ? "Импорт тем" : editor.kind==="edit" ? "Редактировать тему" : "Добавить тему";
  const entries=importDialogueTopics(text,topics.filter(topic=>topic.id!==editor.topic?.id));
  useEffect(()=>{dialog.current?.showModal();},[]);
  function submit(event:FormEvent) {
    event.preventDefault();
    if (entries.length && (importing || entries.length===1)) onSave(entries,editor.topic?.id);
  }
  return <dialog ref={dialog} className="modal exercise-options" aria-label={title} onCancel={onClose}>
    <form onSubmit={submit}>
      <h2>{title}</h2>
      {importing ? <><label className="field">Каждая новая строка — отдельная тема<textarea rows={6} value={text} onChange={event=>setText(event.target.value)} autoFocus/></label>
        <p>Тем для импорта: {entries.length}</p></> : <label className="field">Название темы<input autoFocus maxLength={120} value={text} onChange={event=>setText(event.target.value)}/></label>}
      <div className="exercise-summary-actions">
        <button className="button exercise-secondary" type="button" onClick={onClose}>Отмена</button>
        <button className="button exercise-primary" type="submit" disabled={!entries.length}>{importing ? "Импорт" : editor.kind==="edit" ? "Сохранить" : "Добавить"}</button>
      </div>
    </form>
  </dialog>;
}

export function DialogueTopics({topics,onSave,onRemove,onClose}:{topics:DialogueTopic[];onSave:(titles:string[],id?:string)=>void;onRemove:(id:string)=>void;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [editor,setEditor]=useState<Editor>();
  useEffect(()=>{dialog.current?.showModal();},[]);
  return <>
    <dialog ref={dialog} className="modal exercise-options" aria-label="Темы диалога" onCancel={onClose}>
      <div className="modal-heading"><h2>Темы диалога</h2><button className="icon" aria-label="Закрыть" onClick={onClose}><X size={18}/></button></div>
      <div className="topic-manager-actions"><button type="button" className="button exercise-secondary" onClick={()=>setEditor({kind:"add"})}><Plus size={16}/>Добавить</button>
        <button className="icon" aria-label="Импорт тем" onClick={()=>setEditor({kind:"import"})}><FileUp size={18}/></button></div>
      {topics.map(topic=><div key={topic.id} className="topic-manager-row"><span>{topic.title}</span>
        <button className="icon" aria-label={`Редактировать ${topic.title}`} onClick={()=>setEditor({kind:"edit",topic})}><Pencil size={16}/></button>
        <button className="icon" aria-label={`Удалить ${topic.title}`} onClick={()=>onRemove(topic.id)}><Trash2 size={16}/></button></div>)}
    </dialog>
    {editor && <TopicEditor editor={editor} topics={topics} onClose={()=>setEditor(undefined)} onSave={(titles,id)=>{onSave(titles,id);setEditor(undefined);}}/>}
  </>;
}
