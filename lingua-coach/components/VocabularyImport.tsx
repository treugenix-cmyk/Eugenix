"use client";

import { useMemo, useRef, useState } from "react";
import { BookOpen, ClipboardPaste, FileUp } from "lucide-react";
import { languages, type Settings, type Word } from "../lib/schema";
import { EnglishWordEntry } from "./EnglishWordEntry";
import { importWords, previewImport, readTextImport, readVocabularyFile } from "../lib/vocabulary-import";

type Source = {name:string; rows:Awaited<ReturnType<typeof readVocabularyFile>>};
type Props = {
  words:Word[];
  defaultLanguage:Settings["target"];
  onImport:(words:Word[])=>number;
  onOpenVocabulary:(language:Settings["target"])=>void;
};

export function VocabularyImport({words,defaultLanguage,onImport,onOpenVocabulary}:Props) {
  const [language,setLanguage]=useState(defaultLanguage);
  const [paste,setPaste]=useState("");
  const [source,setSource]=useState<Source|null>(null);
  const [error,setError]=useState("");
  const [reading,setReading]=useState(false);
  const [limit,setLimit]=useState(50);
  const [result,setResult]=useState<{count:number;language:Settings["target"]}|null>(null);
  const sequence=useRef(0);
  const rows=useMemo(()=>source ? previewImport(source.rows,words,language) : [],[source,words,language]);
  const counts={new:0,duplicate:0,error:0};
  for (const row of rows) counts[row.status]++;

  function resetPreview() {
    setSource(null);setResult(null);setError("");setLimit(50);
  }
  function showPreview(name:string,raw:Source["rows"]) {
    setSource({name,rows:raw});
  }
  function readPaste() {
    sequence.current++;setReading(false);resetPreview();
    try {showPreview("Вставленный список",readTextImport(paste));}
    catch (error) {setError(error instanceof Error ? error.message : "Не удалось прочитать список.");}
  }
  async function readFile(file:File) {
    const operation=++sequence.current;
    resetPreview();setReading(true);
    try {
      const raw=await readVocabularyFile(file);
      if (operation===sequence.current) showPreview(file.name,raw);
    } catch (error) {
      if (operation===sequence.current) {
        const excel=/\.xlsx?$/i.test(file.name);
        const message=error instanceof Error ? error.message : "";
        setError(excel && !/^(Файл|Книга)/.test(message)
          ? "Не удалось открыть книгу Excel. Проверьте, что файл можно открыть и он не защищён паролем."
          : message || "Не удалось прочитать файл.");
      }
    } finally {
      if (operation===sequence.current) setReading(false);
    }
  }

  function confirm() {
    const count=onImport(importWords(rows,language));
    setResult({count,language});setSource(null);setPaste("");
  }

  return <section className="surface manager" aria-labelledby="import-title">
    <div className="section-heading"><div className="section-icon"><FileUp size={20}/></div><div><h2 id="import-title">Импорт слов</h2><p>Проверьте список перед добавлением в словарь.</p></div></div>
    <EnglishWordEntry onImport={onImport} onOpenVocabulary={()=>onOpenVocabulary("English")}/>
    <div className="import-batch">
    <h3>Загрузить или вставить список</h3>
    <label className="field import-language">Язык импортируемых слов<select value={language} onChange={event=>setLanguage(event.target.value as Settings["target"])}>
      {languages.map(item=><option key={item}>{item}</option>)}
    </select></label>

    <div className="import-sources">
      <div className="management-form">
        <h3>Загрузить файл</h3><p>XLS, XLSX, CSV, JSON или TXT · до 5 МБ</p>
        <label className="button upload"><FileUp size={16}/> Выбрать файл<input aria-label="Загрузить файл словаря" type="file" accept=".xls,.xlsx,.csv,.json,.txt" onChange={event=>{
          const file=event.target.files?.[0];event.target.value="";
          if (file) void readFile(file);
        }}/></label>
      </div>
      <form className="management-form" onSubmit={event=>{event.preventDefault();readPaste();}}>
        <label className="field">Вставить список<textarea rows={4} value={paste} onChange={event=>setPaste(event.target.value)}
          placeholder={"opportunity — возможность\ntake into account — принимать во внимание\neventually"}/></label>
        <button className="button" type="submit" disabled={!paste.trim()}><ClipboardPaste size={16}/> Проверить список</button>
      </form>
    </div>

    </div>
    {reading && <p className="notice" role="status">Читаем файл…</p>}
    {error && <p className="notice danger" role="alert">{error}</p>}
    {source && <div className="import-preview">
      <h3>Предпросмотр · {source.name}</h3>
      <p className="notice" role="status">Будет добавлено: {counts.new} · Дубликаты: {counts.duplicate} · Ошибки: {counts.error}</p>
      {!rows.length ? <p className="empty-note">В источнике нет слов для импорта.</p> : <div className="table-scroll">
        <table><thead><tr><th scope="col">Строка</th><th scope="col">Слово</th><th scope="col">Перевод</th><th scope="col">Результат</th></tr></thead>
          <tbody>{rows.slice(0,limit).map(row=><tr key={JSON.stringify([row.sheet,row.line])}>
            <td>{row.sheet ? `${row.sheet}, ${row.line}` : row.line}</td>
            <td>{row.term || "—"}</td><td>{row.translation || "—"}</td>
            <td className={`import-${row.status}`}>{row.status==="error" ? row.error : row.status==="duplicate" ? "Дубликат" : "Добавится"}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <div className="manager-tools">
        <button type="button" className="button primary" disabled={!counts.new} onClick={confirm}>Добавить в словарь</button>
        {rows.length>limit && <button type="button" className="button" onClick={()=>setLimit(limit+50)}>Показать ещё ({rows.length-limit})</button>}
      </div>
    </div>}
    {result && <div className="notice" role="status">
      <span>Добавлено слов: {result.count}.</span>
      <button type="button" className="button" onClick={()=>onOpenVocabulary(result.language)}><BookOpen size={16}/> Открыть словарь</button>
    </div>}
  </section>;
}
