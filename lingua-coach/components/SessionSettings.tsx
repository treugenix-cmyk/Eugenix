"use client";

import { useState } from "react";
import { FlaskConical, Play, Settings2 } from "lucide-react";
import { languages, topics, type Settings } from "../lib/schema";

export function SessionSettings({value,onChange,onStart,available,busy,error}:{value:Settings;onChange:(v:Settings)=>void;onStart:()=>void;available:boolean;busy:string;error:string}) {
  const [taskCount,setTaskCount]=useState(String(value.tasks));
  function select<K extends keyof Settings>(label:string,key:K,choices:readonly Settings[K][]) {
    return <label className="field">{label}<select value={value[key]} onChange={event=>onChange({...value,[key]:typeof value[key]==="number" ? Number(event.target.value) : event.target.value})}>
      {choices.map(choice=><option key={choice} value={choice}>{choice}</option>)}
    </select></label>;
  }
  return <section className="surface settings-surface">
    <div className="section-heading"><div className="section-icon"><Settings2 size={20}/></div><div><h2>Параметры сессии</h2><p>Применяются при запуске новой сессии.</p></div></div>
    <form onSubmit={event=>{event.preventDefault();onStart();}}>
      <div className="settings-grid">
        {select("Изучаемый язык","target",languages)}
        {select("Родной язык","native",languages)}
        {select("Уровень CEFR","level",["A1","A2","B1","B2","C1","C2"])}
        {select("Слов на ответ","words",[1,2,3,4,5])}
        <label className="field">Заданий за сессию<input type="number" min={1} max={50} required value={taskCount} onChange={event=>{
          const input=event.target.value;
          setTaskCount(input);
          const tasks=Number(input);
          if (Number.isInteger(tasks) && tasks>=1 && tasks<=50) onChange({...value,tasks});
        }}/></label>
        {select("Тема","topic",["Случайная",...topics])}
        {select("Строгость проверки","strictness",["Мягкая","Обычная","Строгая"])}
        {select("Переход к следующему заданию","advance",["Ручной","Автоматический"])}
        <label className="field">Режим<select value={value.mode} onChange={event=>onChange({...value,mode:event.target.value as Settings["mode"]})}><option value="demo">Деморежим</option><option value="ai" disabled={!available}>OpenAI{!available ? " · нужен ключ" : ""}</option></select></label>
      </div>
      <div className="notice demo-notice"><FlaskConical size={18}/> Деморежим использует готовые английские вопросы и упрощённую проверку. Другие языки, уровень CEFR, строгость и подробный разбор доступны с OpenAI.</div>
      {error && <div className="notice danger" role="alert">{error}</div>}
      <button className="button primary" disabled={!!busy} type="submit"><Play size={16}/>{busy || "Начать новую сессию"}</button>
    </form>
  </section>;
}
