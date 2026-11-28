"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, FileUp, Plus, Search } from "lucide-react";
import { languages, type DictionaryTranslation, type Settings, type Word } from "../lib/schema";
import { emptyStats, normalize, type WordStats } from "../lib/vocabulary";
import { DictionaryCard } from "./DictionaryCard";
import { WordEntryForm } from "./EnglishWordEntry";

export function VocabularyManager({words,stats,language,targetLanguage,onChange,onOpenImport,onTranslate}:{words:Word[];stats:Record<string,WordStats>;language:Settings["target"];targetLanguage:Settings["target"];onChange:(words:Word[])=>void;onOpenImport:()=>void;onTranslate:(word:Word,translation:DictionaryTranslation)=>boolean}) {
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState<Settings["target"]>(language);
  const editor=useRef<HTMLDivElement>(null);
  const [draft,setDraft]=useState<Word|null>(null);
  const [notice,setNotice]=useState("");
  const [deleting,setDeleting]=useState<Word|null>(null);
  const visible = words.filter(word=>word.language===selected && normalize([word.term,word.translation,...(word.translationDetails?.variants.map(item=>item.text) ?? [])].join(" ")).includes(normalize(search)));

  useEffect(()=>{if (draft) editor.current?.scrollIntoView({block:"nearest"});},[draft]);

  function edit(word?:Word) {
    setNotice("");
    setDraft(word ?? {id:crypto.randomUUID(),term:"",translation:"",example:"",language:targetLanguage});
  }
  function save(item:Word) {
    if (words.some(word=>word.id!==item.id && word.language===item.language && normalize(word.term)===normalize(item.term))) {
      return "Такое слово уже есть в словаре.";
    }
    onChange(words.some(word=>word.id===item.id) ? words.map(word=>word.id===item.id ? item : word) : [...words,item]);
    setSelected(item.language);setDraft(null);setNotice("Слово сохранено.");
    return null;
  }
  return <section className="surface manager">
    <div className="section-heading"><div className="section-icon"><BookOpen size={20}/></div><div><h2>Мой словарь</h2><p>{words.length} слов и выражений</p></div></div>
    <div className="manager-tools">
      <label className="search"><Search size={17}/><input aria-label="Поиск слов" placeholder="Найти слово…" value={search} onChange={event=>setSearch(event.target.value)}/></label>
      <select aria-label="Язык словаря" value={selected} onChange={event=>setSelected(event.target.value as Settings["target"])}>{languages.map(item=><option key={item}>{item}</option>)}</select>
      <button className="button" onClick={onOpenImport}><FileUp size={16}/> Импорт</button>
      <button className="button primary" onClick={()=>edit()}><Plus size={17}/> Добавить слово</button>
    </div>
    {draft && <div ref={editor}><WordEntryForm key={draft.id} initial={draft} language={draft.language}
      title={draft.term ? "Редактировать слово" : "Новое слово"} onSave={save} onClose={()=>setDraft(null)}/></div>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {deleting && <div className="notice danger" role="alert"><span>Удалить «{deleting.term}»?</span><button className="button" onClick={()=>{onChange(words.filter(word=>word.id!==deleting.id));setDeleting(null);setDraft(null);}}>Удалить</button><button className="text-button" onClick={()=>setDeleting(null)}>Отмена</button></div>}
    {visible.length ? <div className="dictionary-grid">
      {visible.map(word=><DictionaryCard key={word.id} word={word} stats={stats[word.id] ?? emptyStats}
        onEdit={()=>edit(word)} onDelete={()=>setDeleting(word)} onTranslate={onTranslate}/>)}
    </div> : <p className="empty-note">Слова не найдены.</p>}
  </section>;
}
