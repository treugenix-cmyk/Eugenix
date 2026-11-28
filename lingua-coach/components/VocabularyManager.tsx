"use client";

import { useState } from "react";
import { BookOpen, FileUp, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { languages, type Settings, type Word } from "../lib/schema";
import { emptyStats, normalize, parseImport, type WordStats } from "../lib/vocabulary";

export function VocabularyManager({words,stats,language,onChange}:{words:Word[];stats:Record<string,WordStats>;language:Settings["target"];onChange:(words:Word[])=>void}) {
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState<Settings["target"]>(language);
  const [view,setView]=useState<"edit"|"import"|null>(null);
  const [draft,setDraft]=useState<Word|null>(null);
  const [paste,setPaste]=useState("");
  const [notice,setNotice]=useState("");
  const [deleting,setDeleting]=useState<Word|null>(null);
  const visible = words.filter(word=>word.language===selected && normalize(`${word.term} ${word.translation}`).includes(normalize(search)));

  function edit(word?:Word) {
    setNotice("");
    setDraft(word ?? {id:crypto.randomUUID(),term:"",translation:"",example:"",language:selected});
    setView("edit");
  }
  function save() {
    if (!draft?.term.trim()) return;
    const term=draft.term.trim().replace(/\s+/g," ");
    if (words.some(word=>word.id!==draft.id && word.language===draft.language && normalize(word.term)===normalize(term))) {
      setNotice("Такое слово уже есть в словаре.");return;
    }
    const item={...draft,term,translation:draft.translation.trim(),example:draft.example.trim()};
    onChange(words.some(word=>word.id===draft.id) ? words.map(word=>word.id===draft.id ? item : word) : [...words,item]);
    setSelected(item.language);setView(null);setNotice("Слово сохранено.");
  }
  function importWords(text:string,csv=false) {
    const imported=parseImport(text,words,selected,csv);
    if (imported.length) {onChange([...words,...imported]);setPaste("");setView(null);}
    setNotice(imported.length ? `Добавлено слов: ${imported.length}.` : "Новых слов для импорта нет.");
  }
  return <section className="surface manager">
    <div className="section-heading"><div className="section-icon"><BookOpen size={20}/></div><div><h2>Мой словарь</h2><p>{words.length} слов и выражений</p></div></div>
    <div className="manager-tools">
      <label className="search"><Search size={17}/><input aria-label="Поиск слов" placeholder="Найти слово…" value={search} onChange={event=>setSearch(event.target.value)}/></label>
      <select aria-label="Язык словаря" value={selected} onChange={event=>setSelected(event.target.value as Settings["target"])}>{languages.map(item=><option key={item}>{item}</option>)}</select>
      <button className="button" onClick={()=>{setNotice("");setView(view==="import"?null:"import");}}><FileUp size={16}/> Импорт</button>
      <button className="button primary" onClick={()=>edit()}><Plus size={17}/> Добавить слово</button>
    </div>
    {view==="edit" && draft && <form className="management-form" onSubmit={event=>{event.preventDefault();save();}}>
      <div className="modal-heading"><h3>{words.some(word=>word.id===draft.id) ? "Редактировать слово" : "Новое слово"}</h3><button className="icon" type="button" aria-label="Закрыть форму" onClick={()=>setView(null)}><X size={18}/></button></div>
      <div className="settings-grid">
        <label className="field">Слово или выражение<input required maxLength={120} value={draft.term} onChange={event=>setDraft({...draft,term:event.target.value})}/></label>
        <label className="field">Перевод<input maxLength={240} value={draft.translation} onChange={event=>setDraft({...draft,translation:event.target.value})}/></label>
        <label className="field">Пример<input maxLength={600} value={draft.example} onChange={event=>setDraft({...draft,example:event.target.value})}/></label>
        <label className="field">Язык<select value={draft.language} onChange={event=>setDraft({...draft,language:event.target.value as Settings["target"]})}>{languages.map(item=><option key={item}>{item}</option>)}</select></label>
      </div><button className="button primary" type="submit">Сохранить</button>
    </form>}
    {view==="import" && <div className="management-form">
      <div className="modal-heading"><h3>Импорт слов · {selected}</h3><button className="icon" aria-label="Закрыть импорт" onClick={()=>setView(null)}><X size={18}/></button></div>
      <label className="field">Одно слово или выражение на строку<textarea rows={5} placeholder={"overcome — преодолевать\ntake into account — принимать во внимание"} value={paste} onChange={event=>setPaste(event.target.value)}/></label>
      <div className="manager-tools"><button className="button primary" disabled={!paste.trim()} onClick={()=>importWords(paste)}>Импортировать текст</button>
        <label className="button upload"><FileUp size={16}/> Открыть TXT или CSV<input type="file" accept=".txt,.csv,text/plain,text/csv" onChange={async event=>{
          const file=event.target.files?.[0];event.target.value="";
          if (!file) return;
          if (!/\.(txt|csv)$/i.test(file.name) || file.size>2_000_000) {setNotice("Выберите TXT или CSV размером до 2 МБ.");return;}
          try {importWords(await file.text(),/\.csv$/i.test(file.name));}catch {setNotice("Не удалось прочитать файл.");}
        }}/></label></div>
    </div>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {deleting && <div className="notice danger" role="alert"><span>Удалить «{deleting.term}»?</span><button className="button" onClick={()=>{onChange(words.filter(word=>word.id!==deleting.id));setDeleting(null);setView(null);}}>Удалить</button><button className="text-button" onClick={()=>setDeleting(null)}>Отмена</button></div>}
    <div className="table-scroll"><table><thead><tr><th>Слово</th><th>Перевод</th><th>Показы</th><th>Успешно</th><th>Неудачно</th><th>Последнее употребление</th><th><span className="sr-only">Действия</span></th></tr></thead><tbody>
      {visible.map(word=>{
        const record=stats[word.id] ?? emptyStats;
        return <tr key={word.id}><td><strong>{word.term}</strong></td><td>{word.translation || "—"}</td><td>{record.shown}</td><td>{record.success}</td><td>{record.failed}</td><td>{record.lastUsed ? new Date(record.lastUsed).toLocaleDateString("ru-RU") : "—"}</td><td><div className="row-actions"><button className="icon" aria-label={`Редактировать ${word.term}`} onClick={()=>edit(word)}><Pencil size={16}/></button><button className="icon" aria-label={`Удалить ${word.term}`} onClick={()=>setDeleting(word)}><Trash2 size={16}/></button></div></td></tr>;
      })}
    </tbody></table>{!visible.length && <p className="empty-note">Слова не найдены.</p>}</div>
  </section>;
}
