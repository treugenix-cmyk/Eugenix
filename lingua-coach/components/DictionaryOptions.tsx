"use client";

import {useEffect,useId,useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {BookOpen,Check,Languages,Lightbulb,MessagesSquare,Plus,RefreshCw,X} from "lucide-react";
import {suggestionKey,type SuggestionRequest,type SuggestionResponse} from "../lib/dictionary-suggestions";
import {openOptionDraft,updateOptionDraft,uniqueOptions,type OptionDraft,type OptionKind} from "../lib/dictionary-options";
import {exampleTranslationKey,getExampleTranslation} from "../lib/example-translations";
import {HanziEdit} from "./HanziEdit";
import {SpeechButtons,useVoice} from "./VoiceControls";

export type Panel=OptionKind|"association";
const labels:Record<Panel,string>={translation:"Переводы",example:"Примеры",synonym:"Синонимы",phrase:"Устойчивые словосочетания",association:"Ассоциации"};
const placeholders:Record<Panel,string>={translation:"Свой перевод...",example:"Свой пример...",synonym:"Свой синоним...",phrase:"Своё словосочетание...",association:"Своя ассоциация..."};
const limits:Record<Panel,number>={translation:240,example:600,synonym:120,phrase:240,association:1000};
function SynonymIcon() {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M10 9 6 15m8-6 4 6"/><circle cx="12" cy="6" r="3"/><circle cx="5" cy="18" r="3"/><circle cx="19" cy="18" r="3"/>
  </svg>;
}
const icons={translation:Languages,example:BookOpen,synonym:SynonymIcon,phrase:MessagesSquare,association:Lightbulb};

export function CardActions({panel,onPanel,membership,association=false,children}:{panel:Panel|null;onPanel:(value:Panel|null)=>void;membership?:ReactNode;association?:boolean;children?:ReactNode}) {
  const panels:Panel[]=[...(association ? ["association" as const] : []),"synonym","phrase","example","translation"];
  return <div className="lex-actions">
    <div className="lex-membership">{membership}{children}</div>
    {panels.map(kind=>{
      const Icon=icons[kind];
      return <button key={kind} className="icon" type="button" aria-label={labels[kind]} title={labels[kind]}
        aria-expanded={panel===kind} onClick={()=>onPanel(panel===kind ? null : kind)}><Icon size={19}/></button>;
    })}
  </div>;
}
export function CompactOptions({items}:{items:readonly string[]}) {
  return items.length ? <div className="lex-compact">{items.map((item,index)=><span key={item}>{item}{index<items.length-1 ? ", " : ""}</span>)}</div> : null;
}

export type OptionRow={id:string;text:string;state:"available"|"active"|"saved"};
export function optionRows(saved:readonly string[],items:readonly string[]):OptionRow[] {
  const keys=new Set(saved.map(suggestionKey));
  return uniqueOptions([...items,...saved]).map(text=>({id:suggestionKey(text),text,state:keys.has(suggestionKey(text)) ? "active" : "available"}));
}
export function useOptionDraft<P extends Panel,S>(saved:S,commit:(draft:OptionDraft<P,S>)=>boolean) {
  const [draft,setDraft]=useState<OptionDraft<P,S>|null>(null);
  const latest=useRef<OptionDraft<P,S>|null>(null);
  const sequence=useRef(0);
  const saving=useRef(false);
  function setPanel(panel:P|null) {
    const next=panel===null ? null : openOptionDraft(++sequence.current,panel,saved);
    latest.current=next;
    setDraft(next);
  }
  function update(id:number,change:(value:S)=>S|undefined) {
    if (saving.current) return false;
    const next=updateOptionDraft(latest.current,id,change);
    if (!next) return false;
    latest.current=next;
    setDraft(next);
    return true;
  }
  function confirm() {
    const current=latest.current;
    if (!current || saving.current) return false;
    saving.current=true;
    try {
      if (current.value!==current.original && !commit(current)) return false;
      setPanel(null);
      return true;
    } finally {
      saving.current=false;
    }
  }
  return {draft,setPanel,update,confirm};
}

export function DropdownList({kind,rows,onToggle,onAdd,onText,onGenerate,busy=false,error,retry,onEdit,onConfirm,onCancel,phraseDetails,phraseLanguage}:{kind:Panel;rows:OptionRow[];
  onConfirm:()=>boolean;onCancel:()=>void;onToggle:(row:OptionRow)=>boolean;onAdd:(text:string)=>boolean;onText?:(row:OptionRow)=>boolean;
  phraseDetails?:SuggestionResponse["phraseDetails"];phraseLanguage?:string;
  onGenerate?:()=>void;busy?:boolean;error?:string;retry?:()=>void;onEdit?:(row:OptionRow,text:string)=>boolean}) {
  const [draft,setDraft]=useState("");
  const [failed,setFailed]=useState(false);
  const detailsId=useId();
  const header=useRef<HTMLDivElement>(null);
  useEffect(()=>{header.current?.scrollIntoView({block:"nearest"});},[]);
  const key=suggestionKey(draft);
  const canAdd=!!key && !rows.some(row=>suggestionKey(row.text)===key);
  function run(action:()=>boolean) {
    const saved=action();
    setFailed(!saved);
    return saved;
  }
  return <section className="lex-options" aria-label={labels[kind]} onKeyDown={event=>{
    if (event.key==="Escape" && !event.defaultPrevented && !(event.target as HTMLElement).closest(".hanzi-edit")) onCancel();
  }}>
    <div className="lex-option-header" ref={header}>
      {onGenerate && <button type="button" className="icon" aria-label="Сгенерировать ассоциации" title="Сгенерировать ассоциации"
      disabled={busy} onClick={onGenerate}><RefreshCw size={18} className={busy ? "spin" : undefined}/></button>}
      <button type="button" className="lex-option-close" aria-label="Отменить изменения списка" onClick={onCancel}><X size={18}/></button>
      <button type="button" className="lex-option-confirm" onClick={()=>run(onConfirm)}>OK</button>
    </div>
    {failed && <small role="alert">Не удалось сохранить изменение.</small>}
    <div className="lex-option-body">
      {rows.map(row=>{
        const details=phraseDetails?.[row.id];
        return <div key={row.id} className="lex-option" data-state={row.state}>
        {onEdit ? <HanziEdit value={row.text} label={`Редактировать пример: ${row.text}`} textTrigger multiline maxLength={600}
          onSave={text=>run(()=>onEdit(row,text))}/> : phraseLanguage ? <div className="lex-phrase">
          <div className="lex-spoken">
            <SpeechButtons id={`${detailsId}-${row.id}`} text={row.text} language={phraseLanguage} label={`Озвучить словосочетание: ${row.text}`} compact/>
            <button type="button" className="lex-text" lang={phraseLanguage} onClick={()=>run(()=>onToggle(row))}>{row.text}</button>
          </div>
          {details?.pinyin && <small lang="zh-Latn">{details.pinyin}</small>}
          {details?.translation && <small lang="ru">{details.translation}</small>}
        </div> : <button type="button" className="lex-text" onClick={()=>{
          if (onText) run(()=>onText(row)); else run(()=>onToggle(row));
        }}>{row.text}</button>}
        <button type="button" className="icon" aria-label={`${row.state==="available" ? "Добавить" : "Убрать"}: ${row.text}`}
          aria-pressed={row.state!=="available"} onClick={()=>run(()=>onToggle(row))}>
          {row.state==="available" ? <Plus size={18}/> : <Check size={18}/>}
        </button>
      </div>;})}
      {busy && <small role="status">Подбираем варианты…</small>}
      {error && <small role="status">{error} {retry && <button type="button" className="text-button" onClick={retry}>Повторить</button>}</small>}
      <form className="lex-option" onSubmit={event=>{
        event.preventDefault();
        if (canAdd && run(()=>onAdd(draft.trim()))) setDraft("");
      }}>
        <input aria-label={placeholders[kind]} placeholder={placeholders[kind]} maxLength={limits[kind]} value={draft} onChange={event=>setDraft(event.target.value)}/>
        <button className="icon" type="submit" aria-label="Добавить свой вариант" disabled={!canAdd}><Plus size={18}/></button>
      </form>
    </div>
  </section>;
}

export function useDictionarySuggestions(input:SuggestionRequest|null,cached:boolean,onReceive:(items:string[],phraseDetails?:SuggestionResponse["phraseDetails"])=>boolean,key:string) {
  const {service}=useVoice();
  const [attempt,retry]=useState(0);
  const [status,setStatus]=useState<{key:string;error:string}>();
  const current=useRef({input,onReceive,key});
  useLayoutEffect(()=>{current.current={input,onReceive,key};},[input,onReceive,key]);
  const missing=!!input && !cached;
  useEffect(()=>{
    const request=current.current.input;
    if (!missing || !request) return;
    const controller=new AbortController();
    service.suggestDictionary(request,controller.signal).then(({items,phraseDetails})=>{
      if (!controller.signal.aborted && current.current.key===key && !current.current.onReceive(items,phraseDetails)) setStatus({key,error:"Не удалось сохранить варианты."});
    }).catch(()=>{
      if (!controller.signal.aborted) setStatus({key,error:"Не удалось получить варианты."});
    });
    return ()=>controller.abort();
  },[attempt,key,missing,service]);
  const error=status?.key===key ? status?.error : undefined;
  return {busy:missing && !error,error:missing ? error : undefined,retry:()=>{setStatus(undefined);retry(value=>value+1);}};
}

export function DictionaryExample({id,text,language,translation,removed,onTranslation,speech=true}:{id:string;text:string;language:string;
  translation:string;removed?:boolean;speech?:boolean;onTranslation:(text:string,manual:boolean)=>boolean}) {
  const {service}=useVoice();
  const details=useId();
  const [open,setOpen]=useState(false);
  const [state,setState]=useState<"idle"|"busy"|"error">("idle");
  const request=useRef(false);
  const alive=useRef(false);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
  const latest=useRef(onTranslation);
  useLayoutEffect(()=>{latest.current=onTranslation;},[onTranslation]);
  async function load() {
    if (request.current) return;
    request.current=true;setState("busy");
    try {
      const value=await getExampleTranslation(exampleTranslationKey(text,language,"ru"),async ()=>(await service.translateText(text,"ru")).text);
      if (alive.current) setState(latest.current(value,false) ? "idle" : "error");
    } catch {if (alive.current) setState("error");}
    finally {request.current=false;}
  }
  return <div className="lex-example">
    <div className="lex-spoken">
      {speech && <SpeechButtons id={id} text={text} language={language} label={`Озвучить пример: ${text}`} compact/>}
      <button className="lex-text" type="button" lang={language} aria-expanded={open} aria-controls={details} onClick={()=>{
        setOpen(!open);
        if (!open && !translation && !removed) void load();
      }}>{text}</button>
    </div>
    {open && <div id={details} className="lex-example-translation" data-no-speech={!speech || undefined}>
      {translation && <HanziEdit value={translation} label="Редактировать перевод примера" allowEmpty textTrigger multiline maxLength={1000} onSave={value=>{
        if (!onTranslation(value,true)) return false;
        if (!value.trim()) setOpen(false);
        return true;
      }}/>}
      {!translation && (state==="error" || removed) && <button type="button" className="text-button" onClick={()=>void load()}>Получить перевод примера</button>}
      {!translation && state==="busy" && <small role="status">Переводим…</small>}
    </div>}
  </div>;
}
