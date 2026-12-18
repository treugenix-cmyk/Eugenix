"use client";
import {defaultTestSettings,hintLabels,hintOrder,setHintSlot,type HintSlot,type TestSettings} from "../lib/hanzi-test";
import {SettingsSelect} from "./SettingsSelect";

export function HanziSettings({value=defaultTestSettings,onChange,associationMode="one",onAssociationMode}:{associationMode?:"one"|"all";onAssociationMode:(mode:"one"|"all")=>void;value?:TestSettings;onChange:(value:TestSettings)=>void}) {
  const options=([...hintOrder,"none"] as const).map(value=>({value,label:hintLabels[value]}));
  return <section className="surface hanzi-settings">
    <h2>Тренажёр китайских иероглифов</h2>
    <SettingsSelect label="Количество ассоциаций" value={associationMode}
      options={[{value:"one",label:"Одна ассоциация"},{value:"all",label:"Без ограничений"}]} onChange={onAssociationMode}/>
    <p>Последовательность подсказок в режиме «Тест»</p>
    <ol>{value.order.map((hint,index)=><li key={index}>
      <span aria-hidden="true">{index+1}.</span>
      <SettingsSelect label={`Подсказка ${index+1}`} hideLabel value={hint} options={options}
        onChange={(slot:HintSlot)=>onChange({...value,order:setHintSlot(value.order,index,slot)})}/>
    </li>)}</ol>
    <SettingsSelect label="Объём цветовой подсказки" value={value.colorScope ?? "all"}
      options={[{value:"all",label:"Все иероглифы слова"},{value:"current",label:"Только текущий иероглиф"}]}
      onChange={colorScope=>onChange({...value,colorScope})}/>
    <SettingsSelect label="Содержание цветовой подсказки" value={value.colorContent ?? "both"}
      options={[{value:"both",label:"Компонент и его значение"},{value:"meaning",label:"Только русское значение"}]}
      onChange={colorContent=>onChange({...value,colorContent})}/>
    <SettingsSelect label="Количество ошибок до сброса иероглифа" value={value.errorLimit}
      options={[...([0,1,2,3,4].map(value=>({value,label:String(value)}))),{value:"never",label:"Никогда"}]} onChange={errorLimit=>onChange({...value,errorLimit})}/>
  </section>;
}
