"use client";

import { useState } from "react";
import { Pencil, Settings2 } from "lucide-react";
import { languages, type Settings } from "../lib/schema";
import { SettingsSelect } from "./SettingsSelect";

export function SessionSettings({value,onChange,available,onTopics}:{value:Settings;onChange:(v:Settings)=>void;available:boolean;onTopics:()=>void;}) {
  const [taskCount,setTaskCount]=useState(String(value.tasks));
  function select<K extends keyof Settings>(label:string,key:K,choices:readonly Settings[K][]) {
    return <SettingsSelect label={label} value={value[key]} options={choices.map(choice=>({value:choice,label:String(choice)}))}
      onChange={choice=>onChange({...value,[key]:choice})}/>;
  }
  return <section className="surface settings-surface">
    <div className="dialogue-settings"><SettingsSelect label="Режим" value={value.mode} onChange={mode=>onChange({...value,mode})}
      options={[{value:"demo",label:"Демо"},{value:"ai",label:"OpenAI",disabled:!available}]}/></div>
    <div className="section-heading"><div className="section-icon"><Settings2 size={20}/></div><div><h2>Диалог</h2></div></div>
    <div className="dialogue-settings">
        {select("Изучаемый язык","target",languages)}
        {select("Родной язык","native",languages)}
        {select("Уровень","level",["A1","A2","B1","B2","C1","C2"])}
        {select("Слов на ответ","words",[1,2,3,4,5])}
        <label className="field">Заданий за сессию<input type="number" min={1} max={50} required value={taskCount} onChange={event=>{
          const input=event.target.value;
          setTaskCount(input);
          const tasks=Number(input);
          if (Number.isInteger(tasks) && tasks>=1 && tasks<=50) onChange({...value,tasks});
        }}/></label>
        <div className="field"><span>Тема</span><button type="button" className="button exercise-secondary" onClick={onTopics}><Pencil size={15}/>Редактирование</button></div>
        {select("Строгость проверки","strictness",["Мягкая","Обычная","Строгая"])}
        {select("Переход","advance",["Ручной","Автоматический"])}
    </div>
  </section>;
}
