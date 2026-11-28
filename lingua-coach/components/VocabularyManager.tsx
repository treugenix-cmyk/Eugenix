"use client";

import { useState } from "react";
import { BookOpen, FileUp, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { languages, type Settings, type Word } from "../lib/schema";
import { emptyStats, normalize, type WordStats } from "../lib/vocabulary";
import { sessionLanguage } from "../lib/voice-config";
import { SpeechButtons, SpokenText } from "./VoiceControls";

export function VocabularyManager({words,stats,language,onChange,onOpenImport}:{words:Word[];stats:Record<string,WordStats>;language:Settings["target"];onChange:(words:Word[])=>void;onOpenImport:()=>void}) {
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState<Settings["target"]>(language);
  const [editing,setEditing]=useState(false);
  const [draft,setDraft]=useState<Word|null>(null);
  const [notice,setNotice]=useState("");
  const [deleting,setDeleting]=useState<Word|null>(null);
  const visible = words.filter(word=>word.language===selected && normalize(`${word.term} ${word.translation}`).includes(normalize(search)));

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
    const item={...draft,term,translation:draft.translation.trim(),example:draft.example.trim()};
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
        <label className="field">Перевод<input maxLength={240} value={draft.translation} onChange={event=>setDraft({...draft,translation:event.target.value})}/></label>
        <label className="field">Пример<input maxLength={600} value={draft.example} onChange={event=>setDraft({...draft,example:event.target.value})}/></label>
        <label className="field">Язык<select value={draft.language} onChange={event=>setDraft({...draft,language:event.target.value as Settings["target"]})}>{languages.map(item=><option key={item}>{item}</option>)}</select></label>
      </div><button className="button primary" type="submit">Сохранить</button>
    </form>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {deleting && <div className="notice danger" role="alert"><span>Удалить «{deleting.term}»?</span><button className="button" onClick={()=>{onChange(words.filter(word=>word.id!==deleting.id));setDeleting(null);setEditing(false);}}>Удалить</button><button className="text-button" onClick={()=>setDeleting(null)}>Отмена</button></div>}
    {visible.length ? <div className="dictionary-grid">
      {visible.map(word=>{
        const record=stats[word.id] ?? emptyStats;
        const termId=`dictionary-${word.id}`, translationId=`${termId}-translation`;
        const spokenLanguage=sessionLanguage(word.language);
        return <article className="dictionary-card" key={word.id}>
          <div className="dictionary-row">
            <h3 lang={spokenLanguage}><SpokenText id={termId} text={word.term}/></h3>
            <SpeechButtons id={termId} text={word.term} language={spokenLanguage} label="Озвучить слово"/>
          </div>
          {word.translation && <div className="dictionary-row dictionary-translation">
            <p><SpokenText id={translationId} text={word.translation}/></p>
            <SpeechButtons id={translationId} text={word.translation} label="Озвучить перевод"/>
          </div>}
          {word.example && <p className="dictionary-example" lang={spokenLanguage}>{word.example}</p>}
          <dl className="dictionary-stats">
            <div><dt>Показы</dt><dd>{record.shown}</dd></div>
            <div><dt>Успешно</dt><dd>{record.success}</dd></div>
            <div><dt>Неудачно</dt><dd>{record.failed}</dd></div>
          </dl>
          <div className="dictionary-row dictionary-footer">
            <small>Последнее употребление: {record.lastUsed ? new Date(record.lastUsed).toLocaleDateString("ru-RU") : "—"}</small>
            <div className="row-actions">
              <button className="icon" aria-label={`Редактировать ${word.term}`} onClick={()=>edit(word)}><Pencil size={16}/></button>
              <button className="icon" aria-label={`Удалить ${word.term}`} onClick={()=>setDeleting(word)}><Trash2 size={16}/></button>
            </div>
          </div>
        </article>;
      })}
    </div> : <p className="empty-note">Слова не найдены.</p>}
  </section>;
}
