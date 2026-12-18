"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import {SetPicker} from "./CardSets";
import {membership,type CardSets} from "../lib/card-sets";
import {normalize} from "../lib/vocabulary";
import type { Settings, Word } from "../lib/schema";
import { importWords, previewImport, readTextImport, readVocabularyFile } from "../lib/vocabulary-import";

type Source = Awaited<ReturnType<typeof readVocabularyFile>>;
type Props = {
  words:Word[];
  language:Settings["target"];
  native:Settings["native"];
  sets:CardSets;
  onImport:(words:Word[],terms:string[],ids:string[])=>number;
  onOpenVocabulary:()=>void;
};

export function VocabularyImport({words,language,native,onImport,onOpenVocabulary,sets}:Props) {
  const [ids,setIds]=useState<string[]>([]);
  const [paste,setPaste]=useState("");
  const [source,setSource]=useState<Source|null>(null);
  const [error,setError]=useState("");
  const [reading,setReading]=useState(false);
  const [limit,setLimit]=useState(50);
  const [result,setResult]=useState<number|null>(null);
  const [details,setDetails]=useState<{title:string;lines:string[]}|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if (details) dialog.current?.showModal();},[details]);
  const sequence=useRef(0);
  const rows=useMemo(()=>source ? previewImport(source,words,language) : [],[source,words,language]);
  const counts={new:0,duplicate:0,error:0};
  for (const row of rows) counts[row.status]++;

  function resetPreview() {
    setSource(null);setResult(null);setError("");setLimit(50);
  }
  function readPaste() {
    sequence.current++;setReading(false);resetPreview();
    try {setSource(readTextImport(paste));}
    catch (error) {setError(error instanceof Error ? error.message : "Не удалось прочитать список.");}
  }
  async function readFile(file:File) {
    const operation=++sequence.current;
    resetPreview();setReading(true);
    try {
      const raw=await readVocabularyFile(file);
      if (operation===sequence.current) setSource(raw);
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

  const existing=new Map(words.filter(word=>word.language===language).map(word=>[normalize(word.term),new Set(membership(sets,word.id,"en"))]));
  const linked=new Set(rows.filter(row=>row.status==="duplicate" && existing.has(normalize(row.term)) && ids.some(id=>!existing.get(normalize(row.term))?.has(id))).map(row=>normalize(row.term)));
  const newLinks=[...new Set(rows.filter(row=>row.status!=="error").map(row=>normalize(row.term)))].reduce((total,term)=>total+ids.filter(id=>!existing.get(term)?.has(id)).length,0);

  function confirm() {
    const count=onImport(importWords(rows,language,native),rows.filter(row=>row.status!=="error").map(row=>row.term),language==="English" ? ids : []);
    setResult(count);setSource(null);setPaste("");
  }

  return <section className="import-page" aria-label="Массовый импорт слов">
    <div className="import-file">
      <div><h2>Загрузить файл</h2><p>XLS, XLSX, CSV, JSON, TXT</p></div>
      <label className="button upload">Выбрать файл<input aria-label="Загрузить файл словаря" type="file" accept=".xls,.xlsx,.csv,.json,.txt" onChange={event=>{
        const file=event.target.files?.[0];event.target.value="";
        if (file) void readFile(file);
      }}/></label>
    </div>
    <form className="import-paste" onSubmit={event=>{event.preventDefault();readPaste();}}>
      <label className="field">Вставить список<textarea rows={4} value={paste} onChange={event=>{sequence.current++;setReading(false);setPaste(event.target.value);resetPreview();}}
        placeholder="overcome; преодолевать, справляться; She overcame her fear."/></label>
      <button className="button" type="submit" disabled={!paste.trim()}>Проверить список</button>
    </form>
    {language==="English" && <SetPicker data={sets} language="en" label="Добавить в наборы" value={ids} onApply={setIds}/>}
    {reading && <p className="notice" role="status">Читаем файл…</p>}
    {error && <p className="notice danger" role="alert">{error}</p>}
    {source && <div className="import-preview">
      <p className="import-counts" role="status"><span>Слов: {counts.new}</span><span>Дубликаты: {counts.duplicate}</span><span>Ошибки: {counts.error}</span></p>
      {language==="English" && <small>{ids.length ? `Добавить в наборы: ${sets.sets.filter(set=>ids.includes(set.id)).map(set=>set.name).join(", ")} · Существующих карточек: ${linked.size} · Новых связей: ${newLinks}` : "Добавить только в общий словарь"}</small>}
      {!rows.length ? <p className="empty-note">В источнике нет слов для импорта.</p> :
        <table aria-label="Предпросмотр импорта">
          <colgroup><col className="import-status-col"/><col/><col/><col/></colgroup>
          <thead><tr><th scope="col" aria-label="Статус"/><th scope="col">Слово</th><th scope="col">Перевод</th><th scope="col">Пример</th></tr></thead>
          <tbody>{rows.slice(0,limit).map(row=>{
            const reason=row.status==="duplicate" ? "Слово уже есть в словаре или в этом списке." : row.error ?? "Строку не удалось обработать.";
            const example=row.examples[0] ?? "";
            const abbreviated=example.length>38 ? example.slice(0,38).trimEnd()+"…" : example;
            return <tr key={JSON.stringify([row.sheet,row.line])}>
              <td>{row.status==="new" || (row.status==="duplicate" && linked.has(normalize(row.term))) ? <Check className="import-new" size={17} role="img" aria-label={row.status==="new" ? "Новая карточка" : "Добавить в наборы"}/> :
                <button type="button" className="icon import-error" title={reason} aria-label={reason} onClick={()=>setDetails({title:"Причина отклонения",lines:[reason]})}><X size={17}/></button>}</td>
              <td>{row.term}</td><td>{row.translations.join(", ")}</td>
              <td>{example && <button type="button" className="import-example-button" aria-label={`Примеры: ${row.term}`}
                onClick={()=>setDetails({title:row.term,lines:row.examples})}>{abbreviated}</button>}</td>
            </tr>;
          })}</tbody>
        </table>}
      <div className="manager-tools">
        <button type="button" className="button primary" disabled={!counts.new && !linked.size} onClick={confirm}>Добавить в словарь</button>
        {rows.length>limit && <button type="button" className="button" onClick={()=>setLimit(limit+50)}>Показать ещё ({rows.length-limit})</button>}
      </div>
    </div>}
    {result!==null && <div className="notice" role="status">
      <span>Добавлено слов: {result}.</span>
      <button type="button" className="button" onClick={onOpenVocabulary}>Открыть словарь</button>
    </div>}
    {details && <dialog ref={dialog} className="modal" aria-label={details.title} onCancel={()=>setDetails(null)}>
      <div className="modal-heading"><h2>{details.title}</h2>
        <button type="button" className="icon" aria-label="Закрыть" onClick={()=>setDetails(null)}><X size={18}/></button></div>
      <div className="import-detail-lines">{details.lines.map((line,index)=><p key={index}>{line}</p>)}</div>
    </dialog>}
  </section>;
}
