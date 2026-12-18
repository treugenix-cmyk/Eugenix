"use client";
import {AutoWord} from "./Practice";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, FileUp, LoaderCircle, Plus, RefreshCw, Search } from "lucide-react";
import { gloss } from "../lib/hanzi";
import { activeAssociations, mnemonicKey, starterMnemonic, type HanziCard, type HanziNotebook } from "../lib/hanzi-mnemonics";
import type { Settings } from "../lib/schema";
import { sessionLanguage } from "../lib/voice-config";
import { useVoice } from "./VoiceControls";
import { HanziEdit } from "./HanziEdit";
import { isCatalogCharacter } from "../lib/hanzi-test";
import {HanziDictionaryCard} from "./HanziDictionaryCard";

type Native=Settings["native"];

export function Mnemonic({char,native,cards,onSave,meaning,pinyin,parts=[],associationMode}:{char:string;native:Native;cards:HanziCard[];onSave:(text:string,id?:string)=>boolean;meaning:string;pinyin:string;parts?:{symbol:string;meaning:string}[];associationMode?:HanziNotebook["associationMode"]}) {
  const {service}=useVoice();
  const card=cards.find(card=>card.char===char);
  const [current,...other]=card ? activeAssociations(card,associationMode) : [];
  const [draft,setText]=useState<string>();
  const text=draft ?? current?.text ?? (isCatalogCharacter(char) ? starterMnemonic(char,native) : "");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const previous=useRef(text ? [text] : []);
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  const isSaved=!!current && mnemonicKey(current.text)===mnemonicKey(text);
  function submit(value:string,id?:string) {
    if (!onSave(value,id)) {
      setError("Не удалось сохранить ассоциацию. Попробуйте ещё раз.");
      return false;
    }
    setError("");
    setText(undefined);
    return true;
  }
  async function refresh() {
    if (request.current) return;
    const controller=new AbortController();
    request.current=controller;
    setBusy(true);setError("");
    try {
      const history=[...new Set([current?.text,...previous.current].filter((value):value is string=>!!value))];
      const result=await service.hanziMnemonic(char,native,history,controller.signal,{meaning,pinyin,components:parts.slice(0,96).map(part=>({char:part.symbol,meaning:part.meaning}))});
      if (controller.signal.aborted) return;
      if (current && mnemonicKey(current.text)===mnemonicKey(result)) {
        setText(undefined);
        return;
      }
      previous.current=[...previous.current,result].slice(-30);
      setText(result);
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Не удалось получить ассоциацию.");
    } finally {
      request.current=null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <><div className="hanzi-mnemonic">
    <div><HanziEdit label="Редактировать текущую ассоциацию" value={text} disabled={busy} textTrigger multiline maxLength={1000} onSave={value=>{
      if (draft===undefined && current) return submit(value,current.id);
      setText(value.trim());setError("");return true;
    }}>
      <span lang={sessionLanguage(native)}>{text || "Добавьте ассоциацию."}</span>
    </HanziEdit>
      {error && <small role="status">{error}</small>}
    </div>
    <button type="button" className="icon" aria-label="Новая ассоциация" title="Новая ассоциация" disabled={busy} onClick={()=>void refresh()}>
      {busy ? <LoaderCircle size={17} className="spin"/> : <RefreshCw size={17}/>}
    </button>
    <button type="button" className="icon" data-saved={isSaved} aria-label={isSaved ? "Ассоциация сохранена" : "Сохранить ассоциацию"}
      title={isSaved ? "Ассоциация сохранена" : "Сохранить ассоциацию"} disabled={busy || isSaved || !mnemonicKey(text)} onClick={()=>submit(text)}>
      {isSaved ? <Check size={17}/> : <Plus size={17}/>}
    </button>
  </div>{other.map(item=><div className="lex-association" key={item.id}>
    <HanziEdit value={item.text} textTrigger multiline maxLength={1000} label="Редактировать сохранённую ассоциацию" onSave={value=>submit(value,item.id)}/>
  </div>)}</>;
}

const searchKey=(text:string)=>text.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();

export function HanziCollection({cards,native,translations,onImport,onDeleteCard,notebook,onUpdate,onIdentity,canPractice,onRetryWriting,membership,onExclude,header}:{cards:HanziCard[];native:Native;
  header?:ReactNode;translations:Record<string,string>;
  onImport:()=>void;
  onDeleteCard:(id:string)=>void;notebook:HanziNotebook;onUpdate:(card:HanziCard,update:(card:HanziCard,notebook:HanziNotebook)=>HanziNotebook|undefined)=>boolean;
  membership?:(card:HanziCard)=>ReactNode;
  onExclude?:(id:string)=>void;
  onRetryWriting?:()=>void;
  canPractice:(char:string)=>boolean;
  onIdentity:(id:string,value:string)=>boolean;
}) {
  const [query,setQuery]=useState("");
  const [searchOpen,setSearchOpen]=useState(false);
  const [editError,setEditError]=useState("");
  const meaning=(card:HanziCard)=>translations[card.char] ?? (card.language==="Русский" ? card.meaning : isCatalogCharacter(card.char) ? gloss(card.char,native) : card.meaning);
  function editIdentity(card:HanziCard,text:string) {
    const value=text.trim().normalize("NFKC");
    if (!/^\p{Script=Han}{1,24}$/u.test(value) || notebook.cards.some(item=>item.id!==card.id && item.char===value)) {
      setEditError("Введите другое китайское слово: это значение недопустимо или уже есть в коллекции.");
      return false;
    }
    const saved=onIdentity(card.id,value);
    setEditError(saved ? "" : "Не удалось сохранить китайское слово.");
    return saved;
  }
  const matches=cards.filter(card=>[card.char,card.pinyin,card.meaning,meaning(card),...activeAssociations(card,notebook.associationMode).map(item=>item.text)]
    .some(text=>searchKey(text).includes(searchKey(query))));
  return <div className="hanzi-collection">
    <div className="hanzi-collection-header hanzi-dictionary-header">
      {!onExclude && (header ?? <h2>Словарь</h2>)}
      <button type="button" className="icon" aria-label={searchOpen ? "Скрыть поиск" : "Открыть поиск"} aria-expanded={searchOpen}
        onClick={()=>{setSearchOpen(!searchOpen);setQuery("");}}><Search size={19}/></button>
      {!onExclude && <button type="button" className="icon" aria-label="Импорт ассоциаций" title="Импорт ассоциаций" onClick={onImport}><FileUp size={19}/></button>}
    </div>
    {searchOpen && <input className="hanzi-dictionary-search" aria-label="Поиск" autoFocus type="search" placeholder="Поиск" value={query}
      onChange={event=>setQuery(event.target.value)}/>}
    {editError && <small role="status">{editError}</small>}
    {!matches.length && <p className="empty-note">{cards.length ? "Ничего не найдено." : "Сохранённых ассоциаций пока нет."}</p>}
    {matches[0]&&<AutoWord mode="zh" text={matches[0].char} lang="zh"/>}{matches.map(card=><HanziDictionaryCard key={`${card.id}:${card.char}`} card={card} notebook={notebook} meaning={meaning(card)}
      membership={membership?.(card)} onUpdate={update=>onUpdate(card,update)} onIdentity={value=>editIdentity(card,value)}
      deleteLabel={onExclude ? "Убрать слово из набора" : "Удалить карточку"}
      onDelete={()=>{if (onExclude) onExclude(card.id);else if (window.confirm(`Удалить карточку «${card.char}» из коллекции?`)) onDeleteCard(card.id);}}
      onRetry={canPractice(card.char) ? undefined : onRetryWriting}/>)}
  </div>;
}
