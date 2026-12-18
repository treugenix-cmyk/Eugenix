"use client";

import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {Check,LoaderCircle,RefreshCw,X} from "lucide-react";
import {exampleFor,type ExampleWrite,type HanziExample} from "../lib/hanzi-examples";
import type {HanziNotebook} from "../lib/hanzi-mnemonics";
import {HanziEdit} from "./HanziEdit";
import {SpeechButtons,useVoice} from "./VoiceControls";

export type SaveHanziExample=(word:string,value:HanziExample,options?:ExampleWrite)=>void|boolean;
type Props={word:string;meaning:string;notebook:HanziNotebook;onSave:SaveHanziExample;mode:"lesson"|"card"|"test";active?:boolean;legacy?:string[]};

export function HanziExampleBlock({word,meaning,notebook,onSave,mode,active=true,legacy=[]}:Props) {
  const {service}=useVoice();
  const root=useRef<HTMLDivElement>(null);
  const write=useRef(onSave);
  useEffect(()=>{write.current=onSave;},[onSave]);
  const content=useRef<HTMLDivElement>(null);
  const actions=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const text=content.current, controls=actions.current;
    if (mode!=="card" || !text || !controls) return;
    const layout=()=>{controls.dataset.wrapped=String(controls.offsetTop>=text.offsetTop+text.offsetHeight);};
    const observer=new ResizeObserver(layout);
    observer.observe(text);observer.observe(controls);
    if (text.parentElement) observer.observe(text.parentElement);
    layout();
    return ()=>observer.disconnect();
  },[mode]);
  const request=useRef<AbortController|null>(null);
  const previous=useRef<string[]>([]);
  const [inView,setInView]=useState(false);
  const [localDraft,setDraft]=useState<HanziExample>();
  const [draftBase,setDraftBase]=useState<string>();
  const [expandedText,setExpandedText]=useState<string>();
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const saved=exampleFor(notebook,word);
  const draft=draftBase===saved?.text ? localDraft : undefined;
  const value=draft ?? saved;
  const expanded=!!value && expandedText===value.text;
  const savedText=saved?.text;
  const savedId=saved?.id;
  const savedTranslation=saved?.translation;
  const translationRemoved=saved?.translationRemoved;
  const generatedMeaning=meaning.slice(0,400);

  useEffect(()=>{
    const node=root.current;
    if (mode!=="card" || !node || typeof IntersectionObserver==="undefined") return;
    const observer=new IntersectionObserver(([entry])=>setInView(entry.isIntersecting));
    observer.observe(node);
    return ()=>observer.disconnect();
  },[mode]);
  useEffect(()=>()=>request.current?.abort(),[]);

  // Only load a missing initial example in the active lesson, or translate a visible legacy card.
  useEffect(()=>{
    const initial=mode==="lesson" && active && !savedText;
    const legacy=(mode==="card" ? inView || typeof IntersectionObserver==="undefined" : mode==="lesson" && active) && savedText && !savedTranslation && !translationRemoved;
    if ((!initial && !legacy) || request.current) return;
    const controller=new AbortController();
    request.current=controller;
    const task=Promise.resolve().then(async()=>{
      if (controller.signal.aborted) return;
      setLoading(true);
      try {
        if (legacy && savedText && savedId) {
          const {text}=await service.translateText(savedText,"ru",controller.signal);
          if (!controller.signal.aborted && text.trim()) write.current(word,{id:savedId,text:savedText,translation:text});
        } else {
          const pair=await service.hanziExample(word,generatedMeaning,previous.current,controller.signal);
          if (!controller.signal.aborted) {
            previous.current.push(pair.text);
            write.current(word,{...pair,id:crypto.randomUUID()},{activate:true});
          }
        }
      } catch (issue) {
        if (!controller.signal.aborted) setError(issue instanceof Error ? issue.message : "Не удалось получить предложение.");
      } finally {
        if (request.current===controller) request.current=null;
        if (!controller.signal.aborted) setLoading(false);
      }
    });
    void task;
    return ()=>{
      controller.abort();
      if (request.current===controller) {
        request.current=null;
        setLoading(false);
      }
    };
  },[active,generatedMeaning,inView,mode,savedId,savedText,savedTranslation,translationRemoved,service,word]);

  async function perform(job:(signal:AbortSignal)=>Promise<void>) {
    if (request.current) return;
    const controller=new AbortController();
    request.current=controller;setLoading(true);setError("");
    try {await job(controller.signal);}
    catch (issue) {if (!controller.signal.aborted) setError(issue instanceof Error ? issue.message : "Не удалось выполнить запрос.");}
    finally {
      if (request.current===controller) request.current=null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  function generate() {
    void perform(async signal=>{
      const history=[...new Set([...legacy,...(notebook.exampleBanks?.[word]?.items ?? []).map(item=>item.text),
        ...(value ? [value.text] : []),...previous.current])];
      const pair=await service.hanziExample(word,generatedMeaning,history,signal);
      if (signal.aborted) return;
      const known=exampleFor(notebook,word,pair.text);
      previous.current=[...previous.current,pair.text].slice(-12);
      setDraftBase(savedText);
      setDraft(known?.translation ? known : {...pair,id:known?.id ?? crypto.randomUUID()});
      if (mode==="lesson") setExpandedText(undefined);
    });
  }
  function translate(example:HanziExample) {
    void perform(async signal=>{
      const {text}=await service.translateText(example.text,"ru",signal);
      if (signal.aborted) return;
      if (!text.trim()) throw new Error("Перевод не получен.");
      if (draft) setDraft(current=>current?.text===example.text && !current.edited ? {...current,translation:text.trim()} : current);
      else onSave(word,{...example,translation:text.trim()});
    });
  }
  function editChinese(text:string) {
    const clean=text.trim();
    if (clean===value?.text) return;
    const known=exampleFor(notebook,word,clean);
    const next=known ?? {id:crypto.randomUUID(),text:clean,translation:""};
    if (mode==="card" && !draft) return onSave(word,next,{activate:true,user:true});
    setDraftBase(savedText);
    setDraft(next);
    if (next.translation) return;
    void perform(async signal=>{
      const result=await service.translateText(clean,"ru",signal);
      if (signal.aborted) return;
      if (!result.text.trim()) throw new Error("Перевод не получен.");
      setDraft(current=>current?.text===clean && !current.edited ? {...current,translation:result.text.trim()} : current);
    });
  }
  const translateLabel="Редактировать русский текст предложения";
  const refresh=<button className="icon" type="button" disabled={loading} onClick={generate}
    aria-label="Новое китайское предложение" title="Новое китайское предложение">
    {loading ? <LoaderCircle size={16} className="spin"/> : <RefreshCw size={16}/>}
  </button>;
  if (mode==="test" && !value) return null;
  return <div className="hanzi-example" ref={root}>
    <div className="hanzi-example-line" data-card={mode==="card"}>
      <div className="hanzi-example-content" ref={content}>
      {value && <SpeechButtons id={`hanzi-example-${mode}-${value.id}-${value.text}`} text={value.text} language="zh" label="Озвучить китайский пример" compact stopOnRepeat/>}
      {mode!=="card" ? value && <button type="button" className="hanzi-example-text" lang="zh-Hans" aria-expanded={expanded} onClick={()=>{
        setExpandedText(expanded ? undefined : value.text);
        if (!expanded && !value.translation && !value.translationRemoved) translate(value);
      }}>{value.text}</button> : <HanziEdit value={value?.text ?? ""} label="Редактировать китайское предложение" placeholder="Добавить китайский пример" textTrigger multiline disabled={loading}
        maxLength={1000} onSave={editChinese}><span lang="zh-Hans">{value?.text}</span></HanziEdit>}
      </div>
      <div className="hanzi-example-actions" ref={actions}>
      {mode!=="test" && refresh}
      {mode==="card" && value && <>
        <button className="icon" type="button" data-saved={!draft} disabled={!draft || !draft.translation || loading}
          aria-label="Подтвердить предложение" title="Подтвердить предложение" onClick={()=>{
            if (!draft?.translation) return;
            if (onSave(word,draft,{activate:true,user:draft.edited})===false) {setError("Не удалось сохранить пример.");return;}
            setDraft(undefined);setError("");
          }}><Check size={16}/></button>
        {draft && <button className="icon" type="button" aria-label="Отменить черновик" title="Отменить черновик" onClick={()=>{
          request.current?.abort();request.current=null;setLoading(false);setDraft(undefined);setError("");
        }}><X size={16}/></button>}
      </>}
      </div>
    </div>
    {value && (mode==="card" || expanded) && <div className="hanzi-example-translation" lang="ru">
      {mode==="test" ? <span>{value.translation}</span> : <HanziEdit value={value.translation} label={translateLabel} placeholder="Добавить перевод примера" textTrigger multiline alignActions maxLength={1000} onSave={translation=>{
        const updated={...value,translation:translation.trim(),edited:true};
        if (draft && mode==="card") setDraft(updated);
        else {
          if (onSave(word,updated,{user:true,activate:!saved})===false) return false;
          if (draft) setDraft(saved ? updated : undefined);
        }
      }}/>}
      {!value.translation && !loading && error && <button className="icon" type="button" aria-label="Повторить перевод" onClick={()=>translate(value)}><RefreshCw size={15}/></button>}
    </div>}
    {error && <small role="status" className="hanzi-example-error">{error}</small>}
  </div>;
}
