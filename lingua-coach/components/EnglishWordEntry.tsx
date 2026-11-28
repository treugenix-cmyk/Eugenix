"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BookOpen, Sparkles, X } from "lucide-react";
import type { DictionaryTranslation, EnglishEntrySuggestion, Settings, Word } from "../lib/schema";
import { setWordTranslation, withWordExamples } from "../lib/vocabulary";
import { sessionLanguage } from "../lib/voice-config";
import { useVoice } from "./VoiceControls";
import { WordExampleFields } from "./WordExampleFields";
import { WordTranslationFields } from "./WordTranslationFields";

const blankTranslations:DictionaryTranslation["variants"]=[{text:"",kind:"translation"}];
const blankExamples=[{text:"",translation:""}];

type WordEntryProps = {
  initial?:Word;
  language:Settings["target"];
  title:string;
  onSave:(word:Word)=>string | null;
  onClose?:()=>void;
  onOpenVocabulary?:()=>void;
};

export function EnglishWordEntry({onImport,onOpenVocabulary}:{onImport:(words:Word[])=>number;onOpenVocabulary:()=>void}) {
  return <WordEntryForm language="English" title="Добавить слово вручную" onOpenVocabulary={onOpenVocabulary}
    onSave={word=>onImport([word]) ? null : "Это слово уже есть в английском словаре."}/>;
}

export function WordEntryForm({initial,language,title,onSave,onClose,onOpenVocabulary}:WordEntryProps) {
  const {service}=useVoice();
  const titleId=useId();
  const source=sessionLanguage(language);
  const importing=Boolean(onOpenVocabulary);
  const [term,setTerm]=useState(initial?.term ?? "");
  const [translations,setTranslations]=useState(()=>
    initial?.translationDetails?.variants ?? [{text:initial?.translation ?? "",kind:"translation"}] as DictionaryTranslation["variants"]);
  const [translationLanguage,setTranslationLanguage]=useState(initial?.translationDetails?.language ?? (importing?"ru":"auto"));
  const [examples,setExamples]=useState(()=>initial?.examples ?? (initial?.example ? [{text:initial.example,translation:""}] : blankExamples));
  const [suggestion,setSuggestion]=useState<EnglishEntrySuggestion|null>(null);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [saved,setSaved]=useState("");
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);

  function apply(data:EnglishEntrySuggestion) {
    setTranslationLanguage("ru");
    setTranslations(current=>[{text:data.translation,kind:"translation"},...current.slice(1)]);
    setExamples(data.examples);
    setSuggestion(null);
  }

  async function enrich() {
    if (!term.trim() || request.current) return;
    const operation=new AbortController();
    request.current=operation;
    setPending(true);setError("");setSaved("");setSuggestion(null);
    try {
      const result=await service.suggestEnglishEntry(term.trim(),operation.signal);
      if (operation.signal.aborted) return;
      if (translations[0].text.trim() || examples.some(item=>item.text.trim() || item.translation.trim())) setSuggestion(result);
      else apply(result);
    } catch (error) {
      if (!operation.signal.aborted) setError(error instanceof Error ? error.message : "Не удалось подобрать перевод и примеры.");
    } finally {
      request.current=null;
      if (!operation.signal.aborted) setPending(false);
    }
  }

  function save() {
    if (request.current || !term.trim()) return;
    setError("");setSaved("");
    try {
      const word=withWordExamples(setWordTranslation({
        id:initial?.id ?? crypto.randomUUID(),language,term:term.trim().replace(/\s+/g," "),
        translation:"",example:"",
      },{language:translationLanguage,variants:translations}),examples);
      const failure=onSave(word);
      if (failure) {setError(failure);return;}
      if (!importing) return;
      setSaved(word.term);setTerm("");setTranslations(blankTranslations);setExamples(blankExamples);setSuggestion(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось сохранить слово.");
    }
  }

  return <form className="management-form english-word-entry" aria-labelledby={titleId}
    onSubmit={event=>{event.preventDefault();save();}}>
    <div className="modal-heading"><h3 id={titleId}>{title}</h3>
      {onClose && <button type="button" className="icon" aria-label="Закрыть форму" onClick={onClose}><X size={18}/></button>}
    </div>
    <fieldset disabled={pending}>
      <div className="word-entry-columns">
        <div className="word-entry-source">
          <label className="field">{importing?"Английское слово или выражение":"Слово или выражение"}
            <input lang={source} required maxLength={120} value={term}
              onChange={event=>{setTerm(event.target.value);setSuggestion(null);setSaved("");setError("");}}/>
          </label>
          {language==="English" && <button type="button" className="button" disabled={!term.trim()} onClick={()=>void enrich()}>
            <Sparkles size={15}/> {pending ? "Подбираем перевод и примеры…" : importing ? "Перевести и добавить примеры" : "Добавить перевод и примеры"}
          </button>}
        </div>
        <WordTranslationFields variants={translations} language={translationLanguage} firstLabel={importing?"Русский перевод":"Перевод"} onChange={setTranslations}/>
      </div>
      <WordExampleFields language={source} examples={examples} onChange={setExamples}/>
    </fieldset>
    {pending && <p className="sr-only" role="status">Подбираем перевод и примеры…</p>}
    {suggestion && <div className="dictionary-proposal">
      <h4>Предлагаемый перевод и примеры</h4>
      <p>{suggestion.translation}</p>
      <ul className="word-examples">
        {suggestion.examples.map(({text,translation},index)=><li key={index}><span lang="en">{text}</span><small lang="ru">{translation}</small></li>)}
      </ul>
      <div className="dictionary-proposal-actions">
        <button type="button" className="button" onClick={()=>apply(suggestion)}>Заменить поля</button>
        <button type="button" className="button" onClick={()=>setSuggestion(null)}>Оставить мой текст</button>
      </div>
    </div>}
    {error && <p className="notice danger" role="alert">{error}</p>}
    <button type="submit" className="button primary" disabled={pending || !term.trim()}>{importing?"Добавить в словарь":"Сохранить"}</button>
    {saved && onOpenVocabulary && <div className="notice" role="status">
      <span>Добавлено: {saved}.</span>
      <button type="button" className="button" onClick={onOpenVocabulary}><BookOpen size={16}/> Открыть словарь</button>
    </div>}
  </form>;
}
