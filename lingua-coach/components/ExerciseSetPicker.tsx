"use client";
import {useRef,useState} from "react";
import {Layers,X} from "lucide-react";
import type {CardSets,SetLanguage} from "../lib/card-sets";

export function ExerciseSetPicker({data,language,value,onApply,disabled=false}:{data:CardSets;language:SetLanguage;value:string[];onApply:(ids:string[])=>void;disabled?:boolean}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [draft,setDraft]=useState<string[]>([]);
  const sets=data.sets.filter(set=>set.language===language);
  const chosen=sets.filter(set=>value.includes(set.id));
  const label=chosen.length===0 ? "∞" : chosen.length===1 ? chosen[0].name : String(chosen.length);
  return <>
    <button className="dialogue-set exercise-set-trigger" type="button" aria-label="Выбрать учебные наборы" aria-haspopup="dialog" disabled={disabled}
      title={label} onClick={()=>{setDraft(chosen.map(set=>set.id));dialog.current?.showModal();}}><Layers size={18}/><span>{label}</span></button>
    <dialog className="modal exercise-options" ref={dialog} aria-label="Учебные наборы">
      <div className="modal-heading"><h2>Учебные наборы</h2><button className="icon" aria-label="Закрыть" onClick={()=>dialog.current?.close()}><X size={18}/></button></div>
      {sets.map(set=><label className="exercise-set-option" key={set.id}><input type="checkbox" checked={draft.includes(set.id)}
        onChange={event=>setDraft(ids=>event.target.checked ? [...ids,set.id] : ids.filter(id=>id!==set.id))}/>
        <span>{set.name}</span><small>{new Set(data.links.filter(link=>link.setId===set.id).map(link=>link.cardId)).size}</small></label>)}
      {!sets.length && <p>Нет наборов для этого языка.</p>}
      <button className="button exercise-primary" type="button" onClick={()=>{onApply(draft);dialog.current?.close();}}>Применить</button>
    </dialog>
  </>;
}
