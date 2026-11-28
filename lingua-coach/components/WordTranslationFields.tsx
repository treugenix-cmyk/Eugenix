import { Plus, X } from "lucide-react";
import { maxWordTranslations, type DictionaryTranslation } from "../lib/schema";

type Props = {
  variants:DictionaryTranslation["variants"];
  language:DictionaryTranslation["language"];
  firstLabel:string;
  onChange:(variants:DictionaryTranslation["variants"])=>void;
};

export function WordTranslationFields({variants,language,firstLabel,onChange}:Props) {
  return <div className="word-translation-fields">
    {variants.map((variant,index)=><div className="word-translation-field" key={index}>
      <label className="field">
        {variant.kind==="explanation" ? `Пояснение ${index+1}` : index===0 ? firstLabel : `Перевод ${index+1}`}
        <input lang={language==="auto"?undefined:language} maxLength={240} value={variant.text}
          onChange={event=>onChange(variants.map((item,i)=>i===index ? {...item,text:event.target.value} : item))}/>
      </label>
      {index===0 ? <button type="button" className="button" aria-label="Добавить вариант перевода" title="Добавить вариант перевода"
        disabled={variants.length>=maxWordTranslations}
        onClick={()=>onChange([...variants,{text:"",kind:"translation"}])}><Plus size={17}/></button>
        : <button type="button" className="icon" aria-label={`Удалить вариант ${index+1}`}
          onClick={()=>onChange(variants.filter((_,i)=>i!==index))}><X size={16}/></button>}
    </div>)}
  </div>;
}
