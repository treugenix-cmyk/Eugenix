"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, Sparkles } from "lucide-react";
import type { EnglishEntrySuggestion, Word } from "../lib/schema";
import { withWordExamples } from "../lib/vocabulary";
import { useVoice } from "./VoiceControls";
import { WordExampleFields } from "./WordExampleFields";

const blankExamples=[{text:"",translation:""}];

export function EnglishWordEntry({onImport,onOpenVocabulary}:{onImport:(words:Word[])=>number;onOpenVocabulary:()=>void}) {
  const {service}=useVoice();
  const [term,setTerm]=useState("");
  const [translation,setTranslation]=useState("");
  const [examples,setExamples]=useState(blankExamples);
  const [suggestion,setSuggestion]=useState<EnglishEntrySuggestion|null>(null);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [saved,setSaved]=useState("");
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);

  function apply(data:EnglishEntrySuggestion) {
    setTranslation(data.translation);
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
      if (translation.trim() || examples.some(item=>item.text.trim() || item.translation.trim())) setSuggestion(result);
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
      const word=withWordExamples({
        id:crypto.randomUUID(),language:"English",term:term.trim().replace(/\s+/g," "),
        translation:translation.trim(),example:"",
      },examples);
      if (!onImport([word])) {
        setError("Это слово уже есть в английском словаре.");return;
      }
      setSaved(word.term);setTerm("");setTranslation("");setExamples(blankExamples);setSuggestion(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось сохранить слово.");
    }
  }

  return <form className="management-form english-word-entry" aria-labelledby="english-word-entry-title"
    onSubmit={event=>{event.preventDefault();save();}}>
    <h3 id="english-word-entry-title">Добавить слово вручную</h3>
    <fieldset disabled={pending}>
      <div className="word-entry-columns">
        <div className="word-entry-source">
          <label className="field">Английское слово или выражение
            <input lang="en" required maxLength={120} value={term}
              onChange={event=>{setTerm(event.target.value);setSuggestion(null);setSaved("");setError("");}}/>
          </label>
          <button type="button" className="button" disabled={!term.trim()} onClick={()=>void enrich()}>
            <Sparkles size={15}/> {pending ? "Подбираем перевод и примеры…" : "Перевести и добавить примеры"}
          </button>
        </div>
        <label className="field">Русский перевод
          <input lang="ru" maxLength={240} value={translation} onChange={event=>setTranslation(event.target.value)}/>
        </label>
      </div>
      <WordExampleFields examples={examples} onChange={setExamples}/>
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
    <button type="submit" className="button primary" disabled={pending || !term.trim()}>Добавить в словарь</button>
    {saved && <div className="notice" role="status">
      <span>Добавлено: {saved}.</span>
      <button type="button" className="button" onClick={onOpenVocabulary}><BookOpen size={16}/> Открыть словарь</button>
    </div>}
  </form>;
}
