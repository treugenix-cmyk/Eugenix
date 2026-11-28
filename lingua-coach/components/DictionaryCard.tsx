"use client";

import { useEffect, useRef, useState } from "react";
import { Languages, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import type { DictionaryTranslation, Word } from "../lib/schema";
import type { WordStats } from "../lib/vocabulary";
import { sessionLanguage } from "../lib/voice-config";
import { SpeechButtons, SpokenText, useVoice } from "./VoiceControls";

type Props = {
  word:Word;
  stats:WordStats;
  onEdit:()=>void;
  onDelete:()=>void;
  onTranslate:(word:Word,translation:DictionaryTranslation)=>boolean;
};

function TranslationList({id,translation}:{id:string;translation:DictionaryTranslation}) {
  return <ul className="dictionary-variants">
    {translation.variants.map(({text,kind},index)=>{
      const variantId=`${id}-${index}-${text}`;
      return <li key={variantId} className="dictionary-row dictionary-translation">
        <div>
          <p lang={translation.language==="auto"?undefined:translation.language}><SpokenText id={variantId} text={text}/></p>
          {kind==="explanation" && <small>Пояснение</small>}
        </div>
        <SpeechButtons id={variantId} text={text} language={translation.language} label={`Озвучить перевод ${index+1}`}/>
      </li>;
    })}
  </ul>;
}

export function DictionaryCard({word,stats,onEdit,onDelete,onTranslate}:Props) {
  const {service}=useVoice();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [proposal,setProposal]=useState<{original:Word;translation:DictionaryTranslation}|null>(null);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);

  const termId=`dictionary-${word.id}`;
  const translationId=`${termId}-translation`;
  const spokenLanguage=sessionLanguage(word.language);
  const source=word.language==="English" || word.language==="Русский" ? word.language : null;

  function apply(original:Word,translation:DictionaryTranslation) {
    if (!onTranslate(original,translation)) setError("Карточка изменилась. Запросите перевод заново.");
    setProposal(null);
  }

  async function suggest() {
    if (!source || controller.current) return;
    const operation=new AbortController();
    controller.current=operation;
    setError("");setPending(true);setProposal(null);
    try {
      const translation=await service.translateWord(word.term,source,operation.signal);
      if (operation.signal.aborted) return;
      if (word.translation || word.translationDetails) setProposal({original:word,translation});
      else apply(word,translation);
    } catch (error) {
      if (!operation.signal.aborted) setError(error instanceof Error ? error.message : "Не удалось подобрать перевод.");
    } finally {
      controller.current=null;
      if (!operation.signal.aborted) setPending(false);
    }
  }

  return <article className="dictionary-card">
    <div className="dictionary-row">
      <h3 lang={spokenLanguage}><SpokenText id={termId} text={word.term}/></h3>
      <div className="dictionary-card-actions">
        <SpeechButtons id={termId} text={word.term} language={spokenLanguage} label="Озвучить слово"/>
        <details className="dictionary-menu" onKeyDown={event=>{
          if(event.key==="Escape" && event.currentTarget.open){
            event.currentTarget.open=false;event.currentTarget.querySelector("summary")?.focus();
          }
        }}>
          <summary className="icon" aria-label={`Действия со словом ${word.term}`}><MoreHorizontal size={20}/></summary>
          <div className="dictionary-menu-items" onClick={event=>{event.currentTarget.closest("details")!.open=false;}}>
            <button type="button" className="nav-item" aria-label={`Редактировать ${word.term}`} onClick={onEdit}><Pencil size={16}/> Редактировать</button>
            <button type="button" className="nav-item" aria-label={`Удалить ${word.term}`} onClick={onDelete}><Trash2 size={16}/> Удалить</button>
          </div>
        </details>
      </div>
    </div>
    {word.translationDetails ? <TranslationList id={translationId} translation={word.translationDetails}/>
      : word.translation && <div className="dictionary-row dictionary-translation">
        <p><SpokenText id={translationId} text={word.translation}/></p>
        <SpeechButtons id={translationId} text={word.translation} label="Озвучить перевод"/>
      </div>}
    {source && <button type="button" className="button dictionary-lookup" disabled={pending} onClick={()=>void suggest()}>
      <Languages size={15}/> {pending ? "Подбираем перевод…" : "Подобрать перевод"}
    </button>}
    {error && <p className="notice danger" role="alert">{error}</p>}
    {proposal && <div className="dictionary-proposal">
      <h4>Предлагаемый перевод</h4>
      <TranslationList id={`${translationId}-proposal`} translation={proposal.translation}/>
      <div className="dictionary-proposal-actions">
        <button type="button" className="button primary" onClick={()=>apply(proposal.original,proposal.translation)}>Заменить перевод</button>
        <button type="button" className="button" onClick={()=>setProposal(null)}>Оставить прежний</button>
      </div>
    </div>}
    {word.examples ? <ul className="word-examples">
      {word.examples.map(({text,translation},index)=><li key={index}>
        <span lang={spokenLanguage}>{text}</span>{translation && <small>{translation}</small>}
      </li>)}
    </ul> : word.example && <p className="dictionary-example" lang={spokenLanguage}>{word.example}</p>}
    <dl className="dictionary-stats">
      <div><dt>Показы</dt><dd>{stats.shown}</dd></div>
      <div><dt>Успешно</dt><dd>{stats.success}</dd></div>
      <div><dt>Неудачно</dt><dd>{stats.failed}</dd></div>
    </dl>
    <div className="dictionary-row dictionary-footer">
      <small>Последнее употребление: {stats.lastUsed ? new Date(stats.lastUsed).toLocaleDateString("ru-RU") : "—"}</small>
    </div>
  </article>;
}
