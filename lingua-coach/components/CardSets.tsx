"use client";
import {BookHeading,ExerciseIcon} from "./ExerciseIcons";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {ArrowLeft,Check,ChevronDown,Layers,Pencil,Plus,Trash2,X} from "lucide-react";
import {ALL,UNSET,changeSelection,deleteSet,membership,saveSet,systemSetLabels,type CardSet,type CardSets,type SetLanguage} from "../lib/card-sets";

export function SetPicker({data,language,value,onApply,filter=false,label,iconOnly=false,count,alignEnd=false}:{data:CardSets;language:SetLanguage;value:string[];onApply:(ids:string[])=>void;filter?:boolean;label?:string;iconOnly?:boolean;count?:number;alignEnd?:boolean}) {
  const [draft,setDraft]=useState<string[]>();
  const [up,setUp]=useState(false);
  const ref=useRef<HTMLDivElement>(null), trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if (!draft) return;
    const close=(event:PointerEvent)=>{if (!ref.current?.contains(event.target as Node)) setDraft(undefined);};
    document.addEventListener("pointerdown",close);
    return ()=>document.removeEventListener("pointerdown",close);
  },[draft]);
  const sets=data.sets.filter(set=>set.language===language);
  const options=[...(filter ? [{id:ALL,name:systemSetLabels.all}] : []),...sets,
    ...(filter ? [{id:UNSET,name:systemSetLabels.unset}] : [])];
  const names=options.filter(option=>value.includes(option.id));
  const title=label ?? (names.length>1 ? `Наборы: ${names.length}` : names[0]?.name ?? (filter ? "Выберите наборы" : "Без набора"));
  return <div className="set-picker" data-align-end={alignEnd} ref={ref} onKeyDown={event=>{if (event.key==="Escape" && draft) {event.stopPropagation();setDraft(undefined);trigger.current?.focus();}}}>
    <button ref={trigger} type="button" className={iconOnly ? "icon" : "button set-trigger"} aria-label={iconOnly ? "Выбрать наборы" : undefined} data-unassigned={alignEnd && filter && value.includes(UNSET)} aria-expanded={!!draft} onClick={event=>{
      setUp(window.innerHeight-event.currentTarget.getBoundingClientRect().bottom<250 && event.currentTarget.getBoundingClientRect().top>250);
      setDraft(draft ? undefined : [...value]);
    }}><Layers size={16}/>{iconOnly && count!==undefined && <span>{count}</span>}{!iconOnly && <><span>{title}</span><ChevronDown size={15}/></>}</button>
    {draft && <div className="set-popup" data-up={up}>
      <div className="set-options">
        {options.map(option=><button type="button" role="checkbox" aria-checked={draft.includes(option.id)} key={option.id} onClick={()=>setDraft(changeSelection(draft,option.id))}>
          <span className="set-circle">{draft.includes(option.id) && <Check size={12}/>}</span>{option.name}
        </button>)}
        {!options.length && <small>Нет наборов для этого языка.</small>}
      </div>
      <button type="button" className="button" disabled={filter && !draft.length} onClick={()=>{onApply(draft.filter(id=>options.some(option=>option.id===id)));setDraft(undefined);trigger.current?.focus();}}>Применить</button>
    </div>}
  </div>;
}

export function CardMembership({data,language,id,onApply,iconOnly,showCount=false}:{data:CardSets;language:SetLanguage;id:string;onApply:(ids:string[])=>void;iconOnly?:boolean;showCount?:boolean}) {
  const selected=membership(data,id,language);
  return <SetPicker data={data} language={language} value={selected} onApply={onApply} iconOnly={iconOnly} alignEnd={showCount} count={showCount ? selected.length : undefined}/>;
}

export function CardSetManager({data,onChange,active,onOpen,onLaunch,content}:{data:CardSets;onChange:(update:(value:CardSets)=>CardSets)=>void;
  active?:CardSet;onOpen:(id?:string)=>void;onLaunch:(set:CardSet,mode:"lesson"|"test")=>void;content:ReactNode}) {
  const [language,setLanguage]=useState<SetLanguage>("en");
  const [editor,setEditor]=useState<{id?:string;name:string;language:SetLanguage}>();
  const [error,setError]=useState("");
  const count=(id:string)=>new Set(data.links.filter(link=>link.setId===id).map(link=>link.cardId)).size;
  if (active) return <section className="surface sets-page">
    <div className="sets-heading"><button type="button" className="icon set-back" aria-label="К списку наборов" onClick={()=>onOpen()}><ArrowLeft size={19}/></button><h1>{active.name}</h1><small>Слов: {count(active.id)}</small></div>
    <div className="sets-heading"><button type="button" className="button" onClick={()=>onLaunch(active,"lesson")}><ExerciseIcon kind={active.language==="en" ? "dialogue" : "lesson"}/>{active.language==="en" ? "Диалог" : "Обучение"}</button>
      {active.language==="zh" && <button type="button" className="button" onClick={()=>onLaunch(active,"test")}><ExerciseIcon kind="test"/>Тест</button>}</div>
    {content}
  </section>;
  return <section className="surface sets-page">
    <BookHeading title="Наборы карточек" language={language} onLanguage={value=>{setLanguage(value);setEditor(undefined);setError("");}}>
      <button type="button" className="icon create-set" aria-label="Создать набор" onClick={()=>{setError("");setEditor({name:"",language});}}><Plus size={28}/></button>
    </BookHeading>
    {editor && <form className="sets-editor" onSubmit={event=>{
      event.preventDefault();
      if (!saveSet(data,editor.name,editor.language,editor.id)) {setError("Введите уникальное название набора.");return;}
      onChange(value=>saveSet(value,editor.name,editor.language,editor.id) ?? value);setEditor(undefined);
    }}>
      <label className="field">Название набора<input autoFocus required maxLength={100} value={editor.name} onChange={event=>setEditor({...editor,name:event.target.value})}/></label>
      <button type="submit" className="icon" aria-label="Подтвердить"><Check size={18}/></button>
      <button type="button" className="icon" aria-label="Отменить" onClick={()=>setEditor(undefined)}><X size={18}/></button>
      {error && <small role="alert">{error}</small>}
    </form>}
    <div>{data.sets.filter(set=>set.language===language).map(set=><div key={set.id} className="set-row">
        <button type="button" className="text-button set-name-button" onClick={()=>onOpen(set.id)}>{set.name}</button><small>Слов: {count(set.id)}</small>
        <button className="icon" type="button" aria-label={`Переименовать ${set.name}`} onClick={()=>{setError("");setEditor({id:set.id,name:set.name,language});}}><Pencil size={16}/></button>
        <button className="icon" type="button" aria-label={`Удалить набор ${set.name}`} onClick={()=>{if(window.confirm("Удалить набор? Слова останутся в общем словаре")) onChange(value=>deleteSet(value,set.id));}}><Trash2 size={16}/></button>
      </div>)}
    </div>
  </section>;
}
