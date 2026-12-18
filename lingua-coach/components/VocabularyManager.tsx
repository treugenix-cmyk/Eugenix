"use client";
import {AutoWord} from "./Practice";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, FileUp, Plus, Search } from "lucide-react";
import { type Settings, type Word } from "../lib/schema";
import { normalize } from "../lib/vocabulary";
import {type ComponentProps} from "react";
import { DictionaryCard } from "./DictionaryCard";
import { WordEntryForm } from "./EnglishWordEntry";

export function VocabularyManager({words,settings,onChange,onOpenImport,onUpdate,membership,onExclude,lexical,allWords=words,header}:{header?:ReactNode;words:Word[];allWords?:Word[];settings:Settings;onChange:(words:Word[])=>void;onOpenImport:()=>void;membership?:(word:Word)=>ReactNode;lexical?:(word:Word)=>ComponentProps<typeof DictionaryCard>["lexical"];onExclude?:(id:string)=>void;onUpdate:(id:string,update:(word:Word)=>Word|undefined)=>boolean}) {
  const [search,setSearch]=useState("");
  const [searchOpen,setSearchOpen]=useState(false);
  const searchField=useRef<HTMLInputElement>(null);
  const editor=useRef<HTMLDivElement>(null);
  const [draft,setDraft]=useState<Word|null>(null);
  const [notice,setNotice]=useState("");
  const [deleting,setDeleting]=useState<Word|null>(null);
  const visible = words.filter(word=>normalize([word.term,word.translation,...(word.translationDetails?.variants.map(item=>item.text) ?? [])].join(" ")).includes(normalize(search)));

  useEffect(()=>{if (draft) editor.current?.scrollIntoView({block:"nearest"});},[draft]);

  useEffect(()=>{if (searchOpen) searchField.current?.focus();},[searchOpen]);

  function addWord() {
    setNotice("");
    setDraft({id:crypto.randomUUID(),term:"",translation:"",example:"",language:settings.target});
  }
  function save(item:Word) {
    if (allWords.some(word=>word.id!==item.id && word.language===item.language && normalize(word.term)===normalize(item.term))) {
      return "Такое слово уже есть в словаре.";
    }
    onChange(words.some(word=>word.id===item.id) ? words.map(word=>word.id===item.id ? {...item,englishLexical:word.englishLexical,savedSynonyms:word.savedSynonyms} : word) : [...words,item]);
    setDraft(null);setNotice("Слово сохранено.");
    return null;
  }
  return <section className="surface manager">
    {!onExclude && <div className="dictionary-heading">
      {header ?? <div className="section-heading"><div className="section-icon"><BookOpen size={20}/></div><h1>Словарь</h1></div>}
      <div className="dictionary-card-actions">
        <button type="button" className="icon" title="Поиск" aria-label={searchOpen ? "Скрыть поиск" : "Открыть поиск"}
          aria-expanded={searchOpen} aria-controls="dictionary-search" onClick={()=>{setSearchOpen(!searchOpen);setSearch("");}}><Search size={19}/></button>
        <button type="button" className="icon" title="Импорт" aria-label="Импорт слов" onClick={onOpenImport}><FileUp size={19}/></button>
        <button type="button" className="icon" title="Добавить слово" aria-label="Добавить слово" onClick={addWord}><Plus size={19}/></button>
      </div>
    </div>}
    <div id="dictionary-search" className="dictionary-search-panel" data-open={searchOpen} inert={!searchOpen}>
      <div>
        <label className="search dictionary-search"><Search size={17}/><input ref={searchField} aria-label="Поиск слов" placeholder="Найдите слово"
          value={search} onChange={event=>setSearch(event.target.value)}/></label>
      </div>
    </div>
    {draft && <div ref={editor}><WordEntryForm key={draft.id} initial={draft} language={draft.language}
      title={draft.term ? "Редактировать слово" : "Новое слово"} onSave={save} onClose={()=>setDraft(null)}/></div>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {deleting && <div className="notice danger" role="alert"><span>Удалить «{deleting.term}»?</span><button className="button" onClick={()=>{onChange(words.filter(word=>word.id!==deleting.id));setDeleting(null);setDraft(null);}}>Удалить</button><button className="text-button" onClick={()=>setDeleting(null)}>Отмена</button></div>}
    {visible.length ? <div className="dictionary-grid">
      {visible[0]&&<AutoWord mode="en" text={visible[0].term} lang="en"/>}{visible.map(word=><DictionaryCard key={word.id} word={word} settings={settings}
        lexical={lexical?.(word)} membership={membership?.(word)} deleteLabel={onExclude ? "Убрать слово из набора" : undefined} onDelete={()=>onExclude ? onExclude(word.id) : setDeleting(word)} onUpdate={update=>onUpdate(word.id,update)}/>)}
    </div> : <p className="empty-note">Слова не найдены.</p>}
  </section>;
}
