import type { WordExample } from "../lib/schema";

export function WordExampleFields({examples,onChange}:{examples:WordExample[];onChange:(examples:WordExample[])=>void}) {
  return <fieldset className="word-example-fields">
    <legend>Примеры</legend>
    {examples.map((example,index)=><div className="word-entry-columns" key={index}>
      <label className="field">Пример {index+1} на английском
        <input maxLength={240} value={example.text} onChange={event=>onChange(examples.map((item,i)=>i===index ? {...item,text:event.target.value} : item))}/>
      </label>
      <label className="field">Перевод примера {index+1}
        <input maxLength={240} value={example.translation} onChange={event=>onChange(examples.map((item,i)=>i===index ? {...item,translation:event.target.value} : item))}/>
      </label>
    </div>)}
    {examples.length<3 && <button type="button" className="text-button"
      onClick={()=>onChange([...examples,{text:"",translation:""}])}>Добавить ещё пример</button>}
  </fieldset>;
}
