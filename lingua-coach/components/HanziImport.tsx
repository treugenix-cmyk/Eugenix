"use client";
import {useRef,useState} from "react";
import {ArrowLeft,Check,X} from "lucide-react";
import {readTextImport} from "../lib/vocabulary-import";
import {previewHanziImport,readHanziFile} from "../lib/hanzi-import";
import {useVoice} from "./VoiceControls";
import {SetPicker} from "./CardSets";
import {membership,type CardSets} from "../lib/card-sets";
import type {HanziNotebook} from "../lib/hanzi-mnemonics";

export function HanziImport({notebook,onBack,onImport,sets,inline}:{inline?:boolean;notebook:HanziNotebook;sets:CardSets;onBack:()=>void;
  onImport:(rows:ReturnType<typeof previewHanziImport>,merge:boolean,ids:string[])=>boolean;
}) {
  const {service}=useVoice();
  const [busy,setBusy]=useState(false);
  const [ids,setIds]=useState<string[]>([]);
  const [text,setText]=useState("");
  const [rows,setRows]=useState<ReturnType<typeof previewHanziImport>>([]);
  const [error,setError]=useState("");
  const [merge,setMerge]=useState(false);
  const request=useRef(0);
  const controller=useRef<AbortController|null>(null);
  async function prepare(source:ReturnType<typeof readTextImport>,id:number) {
    if (id!==request.current) return;
    controller.current?.abort();
    const active=new AbortController();
    controller.current=active;
    setBusy(true);
    try {
      const completed=new Map<string,Promise<{pinyin:string;meaning:string}>>();
      // Process sequentially so a pasted list cannot launch a burst of AI requests.
      const next=[];
      for (const row of source) {
        if (active.signal.aborted) return;
        const [term,pinyin="",meaning=""]=row.cells.map(cell=>typeof cell==="string" ? cell.trim() : "");
        if (row.error || !/^\p{Script=Han}{1,24}$/u.test(term) || (pinyin && meaning) || row.cells.slice(6).some(Boolean)) {
          next.push(row);
          continue;
        }
        const saved=notebook.cards.find(card=>card.char===term);
        const knownPinyin=pinyin || saved?.pinyin || "";
        const knownMeaning=meaning || notebook.translations?.[term] || (saved?.language==="Русский" ? saved.meaning : "");
        const key=JSON.stringify([term,knownPinyin,knownMeaning]);
        const details=completed.get(key) ?? (knownPinyin && knownMeaning
          ? Promise.resolve({pinyin:knownPinyin,meaning:knownMeaning})
          : service.hanziWordDetails(term,knownPinyin,knownMeaning,active.signal));
        completed.set(key,details);
        const result=await details.catch(()=>({pinyin:knownPinyin,meaning:knownMeaning}));
        const cells=[...row.cells];
        cells[1]=result.pinyin;cells[2]=result.meaning;
        next.push({...row,cells});
      }
      if (id===request.current) setRows(previewHanziImport(next,notebook));
    } finally {
      if (id===request.current) setBusy(false);
    }
  }
  const linked=new Map(notebook.cards.map(card=>[card.char,new Set(membership(sets,card.id,"zh"))]));
  const pending=(char:string)=>ids.filter(id=>!linked.get(char)?.has(id)).length;
  const linkedWords=new Set(rows.filter(row=>row.status==="duplicate" && linked.has(row.char) && pending(row.char)).map(row=>row.char));
  const newLinks=[...new Set(rows.filter(row=>row.status!=="error").map(row=>row.char))].reduce((total,char)=>total+pending(char),0);
  const count=(status:typeof rows[number]["status"])=>rows.filter(row=>row.status===status).length;
  return <div className="hanzi-collection">
    {!inline && <div className="hanzi-collection-header"><button type="button" className="icon" aria-label="Назад к ассоциациям" onClick={()=>{controller.current?.abort();request.current++;onBack();}}><ArrowLeft size={18}/></button><h2>Импорт ассоциаций</h2></div>}
    <label className="field">Загрузить файл · TXT, CSV, XLSX<input type="file" accept=".txt,.csv,.xlsx" onChange={async event=>{
      const file=event.target.files?.[0];
      if (!file) return;
      const id=++request.current;
      controller.current?.abort();setBusy(false);setError("");setRows([]);
      try {const source=await readHanziFile(file);await prepare(source,id);}
      catch (issue) {if (id===request.current) setError(issue instanceof Error ? issue.message : "Не удалось прочитать файл.");}
      event.target.value="";
    }}/></label>
    <label className="field">Вставить список<textarea rows={4} value={text} placeholder="休; xiū; отдыхать; Человек отдыхает под деревом; 休息一下。"
      onChange={event=>{controller.current?.abort();request.current++;setBusy(false);setText(event.target.value);setRows([]);setError("");}}/></label>
    <button type="button" className="button" disabled={!text.trim() || busy} onClick={()=>{
      const id=++request.current;setError("");setRows([]);
      try {void prepare(readTextImport(text,"csv"),id);}
      catch (issue) {setError(issue instanceof Error ? issue.message : "Не удалось прочитать список.");}
    }}>{busy ? "Проверяем список…" : "Проверить список"}</button>
    <SetPicker data={sets} language="zh" label="Добавить в наборы" value={ids} onApply={setIds}/>
    {error && <p role="alert">{error}</p>}
    {!!rows.length && <>
      <small>Слов: {count("new")} · Дубликаты: {count("duplicate")} · Ошибки: {count("error")}</small>
      <small>{ids.length ? `Добавить в наборы: ${sets.sets.filter(set=>ids.includes(set.id)).map(set=>set.name).join(", ")} · Существующих карточек: ${linkedWords.size} · Новых связей: ${newLinks}` : "Добавить только в общий словарь"}</small>
      <div className="hanzi-import-preview"><table>
        <thead><tr>{["Статус","Слово","Пиньинь","Перевод","Ассоциация","Пример","Перевод примера"].map(label=><th key={label}>{label}</th>)}</tr></thead>
        <tbody>{rows.slice(0,200).map((row,index)=><tr key={index} data-ready={row.status==="new" || (row.status==="duplicate" && (merge || linkedWords.has(row.char)))}>
          <td title={merge && row.updatesAssociation ? "Сохранить ассоциацию из строки" : undefined} aria-label={row.status==="error" ? "Ошибка" : merge && row.updatesAssociation ? "Сохранить ассоциацию из строки" : linkedWords.has(row.char) ? "Добавить в наборы" : row.status==="duplicate" ? "Дубликат" : "Готово"}>{row.status==="new" || (row.status==="duplicate" && (merge || linkedWords.has(row.char))) ? <Check size={16}/> : <X size={16}/>}</td>
          {[row.char,row.pinyin,row.meaning,row.association,row.example,row.exampleTranslation].map((value,i)=><td key={i} title={value}>{value}{i===3 && merge && row.updatesAssociation && <small> · Обновить</small>}</td>)}
        </tr>)}</tbody>
      </table></div>
      {rows.length>200 && <small>Показаны первые 200 строк.</small>}
      {!!count("duplicate") && <label><input type="checkbox" checked={merge} onChange={event=>setMerge(event.target.checked)}/> Обновить дубликаты: дополнить переводы и примеры, заменить ассоциацию указанным непустым текстом</label>}
      <button type="button" className="button primary" disabled={!count("new") && !linkedWords.size && (!merge || !count("duplicate"))} onClick={()=>{if (!onImport(rows,merge,ids)) setError("Не удалось сохранить изменения. Попробуйте ещё раз.");}}>Импортировать</button>
    </>}
  </div>;
}
