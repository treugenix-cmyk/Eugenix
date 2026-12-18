"use client";
import {useLayoutEffect,useRef,useState} from "react";
import {Check,Pencil,X} from "lucide-react";

export function HanziEdit({value,label,hideValue,onSave,children,maxLength=280,disabled=false,textTrigger=false,multiline=false,allowEmpty=false,alignActions=false,placeholder}:{value:string;label:string;hideValue?:boolean;
  onSave:(value:string)=>void|boolean;children?:React.ReactNode;maxLength?:number;disabled?:boolean;textTrigger?:boolean;multiline?:boolean;allowEmpty?:boolean;alignActions?:boolean;placeholder?:string;
}) {
  const [draft,setDraft]=useState<string|null>(null);
  const textarea=useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(()=>{
    const field=textarea.current;
    if (!field) return;
    const resize=()=>{
      field.style.height="auto";
      field.style.height=`${field.scrollHeight+2}px`;
    };
    resize();
    window.addEventListener("resize",resize);
    return ()=>window.removeEventListener("resize",resize);
  },[draft]);
  function confirm() {
    if (draft!==null && (allowEmpty || draft.trim()) && onSave(draft)!==false) setDraft(null);
  }
  return <span className="hanzi-edit" data-align-actions={alignActions || undefined}>
    {draft===null ? <>
      {textTrigger
        ? <button type="button" className="hanzi-example-text" aria-label={label} title={label} disabled={disabled} onClick={()=>setDraft(value)}>{value ? children ?? value : placeholder ?? label}</button>
        : <>{hideValue ? null : children ?? <span>{value}</span>}
          <button type="button" className="icon" aria-label={label} title={label} disabled={disabled} onClick={()=>setDraft(value)}><Pencil size={15}/></button>
        </>}
    </> : <>
      {multiline ? <textarea ref={textarea} aria-label={label} value={draft} rows={2} maxLength={maxLength} onChange={event=>setDraft(event.target.value)}
        onKeyDown={event=>{if (event.key==="Escape") setDraft(null);}} autoFocus/>
        : <input aria-label={label} value={draft} maxLength={maxLength} onChange={event=>setDraft(event.target.value)}
          onKeyDown={event=>{if (event.key==="Escape") setDraft(null);if (event.key==="Enter") confirm();}} autoFocus/>}
      <button type="button" className="icon" aria-label="Сохранить изменение" disabled={!allowEmpty && !draft.trim()} onClick={confirm}><Check size={17}/></button>
      <button type="button" className="icon" aria-label="Отменить изменение" onClick={()=>setDraft(null)}><X size={17}/></button>
    </>}
  </span>;
}
