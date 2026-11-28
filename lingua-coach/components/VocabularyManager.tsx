"use client";

import { useState } from "react";
import { BookOpen, FileUp, Plus, Search, X } from "lucide-react";
import { languages, type DictionaryTranslation, type Settings, type Word } from "../lib/schema";
import { emptyStats, normalize, setWordTranslation, withWordExamples, type WordStats } from "../lib/vocabulary";
import { DictionaryCard } from "./DictionaryCard";
import { WordExampleFields } from "./WordExampleFields";

export function VocabularyManager({words,stats,language,onChange,onOpenImport,onTranslate}:{words:Word[];stats:Record<string,WordStats>;language:Settings["target"];onChange:(words:Word[])=>void;onOpenImport:()=>void;onTranslate:(word:Word,translation:DictionaryTranslation)=>boolean}) {
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState<Settings["target"]>(language);
  const [editing,setEditing]=useState(false);
  const [draft,setDraft]=useState<Word|null>(null);
  const [notice,setNotice]=useState("");
  const [deleting,setDeleting]=useState<Word|null>(null);
  const visible = words.filter(word=>word.language===selected && normalize([word.term,word.translation,...(word.translationDetails?.variants.map(item=>item.text) ?? [])].join(" ")).includes(normalize(search)));

  function edit(word?:Word) {
    setNotice("");
    setDraft(word ?? {id:crypto.randomUUID(),term:"",translation:"",example:"",language:selected});
    setEditing(true);
  }
  function save() {
    if (!draft?.term.trim()) return;
    const term=draft.term.trim().replace(/\s+/g," ");
    if (words.some(word=>word.id!==draft.id && word.language===draft.language && normalize(word.term)===normalize(term))) {
      setNotice("Такое слово уже есть в словаре.");return;
    }
    let updated={...draft,term,translation:draft.translation.trim(),example:draft.example.trim()};
    try {
      if (draft.examples) updated=withWordExamples(updated,draft.examples);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось сохранить примеры.");return;
    }
    const variants=draft.translationDetails?.variants.map(variant=>({...variant,text:variant.text.trim()})).filter(variant=>variant.text);
    const item=draft.translationDetails
      ? setWordTranslation(updated,variants?.length ? {...draft.translationDetails,variants} : undefined)
      : updated;
    onChange(words.some(word=>word.id===draft.id) ? words.map(word=>word.id===draft.id ? item : word) : [...words,item]);
    setSelected(item.language);setEditing(false);setNotice("Слово сохранено.");
  }
  return <section className="surface manager">
    <div className="section-heading"><div className="section-icon"><BookOpen size={20}/></div><div><h2>Мой словарь</h2><p>{words.length} слов и выражений</p></div></div>
    <div className="manager-tools">
      <label className="search"><Search size={17}/><input aria-label="Поиск слов" placeholder="Найти слово…" value={search} onChange={event=>setSearch(event.target.value)}/></label>
      <select aria-label="Язык словаря" value={selected} onChange={event=>setSelected(event.target.value as Settings["target"])}>{languages.map(item=><option key={item}>{item}</option>)}</select>
      <button className="button" onClick={onOpenImport}><FileUp size={16}/> Импорт</button>
      <button className="button primary" onClick={()=>edit()}><Plus size={17}/> Добавить слово</button>
    </div>
    {editing && draft && <form className="management-form" onSubmit={event=>{event.preventDefault();save();}}>
      <div className="modal-heading"><h3>{words.some(word=>word.id===draft.id) ? "Редактировать слово" : "Новое слово"}</h3><button className="icon" type="button" aria-label="Закрыть форму" onClick={()=>setEditing(false)}><X size={18}/></button></div>
      <div className="settings-grid">
        <label className="field">Слово или выражение<input required maxLength={120} value={draft.term} onChange={event=>setDraft({...draft,term:event.target.value})}/></label>
        {draft.translationDetails ? draft.translationDetails.variants.map((variant,index)=>{
          const details=draft.translationDetails!;
          return <label className="field" key={index}>{variant.kind==="explanation"?"Пояснение":"Перевод"} {index+1}
            <input maxLength={240} value={variant.text} onChange={event=>setDraft({...draft,translationDetails:{...details,
              variants:details.variants.map((item,position)=>position===index ? {...item,text:event.target.value} : item),
            }})}/>
          </label>;
        }) : <label className="field">Перевод<input maxLength={240} value={draft.translation} onChange={event=>setDraft({...draft,translation:event.target.value})}/></label>}
        {!draft.examples && <label className="field">Пример<input maxLength={600} value={draft.example} onChange={event=>setDraft({...draft,example:event.target.value})}/></label>}
        <label className="field">Язык<select value={draft.language} onChange={event=>setDraft({...draft,language:event.target.value as Settings["target"]})}>{languages.map(item=><option key={item}>{item}</option>)}</select></label>
      </div>
      {draft.examples && <WordExampleFields examples={draft.examples} onChange={examples=>setDraft({...draft,examples})}/>}
      <button className="button primary" type="submit">Сохранить</button>
    </form>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {deleting && <div className="notice danger" role="alert"><span>Удалить «{deleting.term}»?</span><button className="button" onClick={()=>{onChange(words.filter(word=>word.id!==deleting.id));setDeleting(null);setEditing(false);}}>Удалить</button><button className="text-button" onClick={()=>setDeleting(null)}>Отмена</button></div>}
    {visible.length ? <div className="dictionary-grid">
      {visible.map(word=><DictionaryCard key={word.id} word={word} stats={stats[word.id] ?? emptyStats}
        onEdit={()=>edit(word)} onDelete={()=>setDeleting(word)} onTranslate={onTranslate}/>)}
    </div> : <p className="empty-note">Слова не найдены.</p>}
  </section>;
}
