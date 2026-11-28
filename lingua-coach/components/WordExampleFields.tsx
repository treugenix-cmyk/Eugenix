import { Plus, X } from "lucide-react";
import { maxWordExamples, type WordExample } from "../lib/schema";

export function WordExampleFields({examples,language,onChange}:{examples:WordExample[];language:string;onChange:(examples:WordExample[])=>void}) {
  return <fieldset className="word-example-fields">
    <legend>Примеры</legend>
    {examples.map((example,index)=><div className="word-entry-columns" key={index}>
      <div className="word-translation-field">
        <label className="field">Пример {index+1}{language==="en" ? " на английском" : ""}
          <input lang={language} maxLength={600} value={example.text} onChange={event=>onChange(examples.map((item,i)=>i===index ? {...item,text:event.target.value} : item))}/>
        </label>
        <div className="word-example-actions">
          {index===0 && <button type="button" className="button" aria-label="Добавить пример" title="Добавить пример"
            disabled={examples.length>=maxWordExamples} onClick={()=>onChange([...examples,{text:"",translation:""}])}><Plus size={17}/></button>}
          {(examples.length>1 || example.text || example.translation) && <button type="button" className="icon" aria-label={`Удалить пример ${index+1}`}
            onClick={()=>onChange(examples.length===1 ? [{text:"",translation:""}] : examples.filter((_,i)=>i!==index))}><X size={16}/></button>}
        </div>
      </div>
      <label className="field">Перевод примера {index+1}
        <input maxLength={240} value={example.translation} onChange={event=>onChange(examples.map((item,i)=>i===index ? {...item,translation:event.target.value} : item))}/>
      </label>
    </div>)}
  </fieldset>;
}
