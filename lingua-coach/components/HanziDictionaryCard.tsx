"use client";
import {Annotated} from "./Gloss";
import {openFlash} from "./Practice";

import {useEffect,useRef,useState,type ReactNode} from "react";
import {RefreshCw,Trash2} from "lucide-react";
import {exampleFor,selectedExampleTexts} from "../lib/hanzi-examples";
import {activeAssociations,removeAssociation,replaceAssociationOptions,updateCardAssociation,type HanziCard,type HanziNotebook} from "../lib/hanzi-mnemonics";
import {isStudyPhrase,phraseCacheKey,suggestionKey,type SuggestionRequest} from "../lib/dictionary-suggestions";
import {applyOptionFields,editExampleTranslation,toggleOption,uniqueOptions,type OptionKind} from "../lib/dictionary-options";
import {maxWordExamples,maxWordTranslations} from "../lib/schema";
import {CardActions,CompactOptions,DictionaryExample,DropdownList,optionRows,useDictionarySuggestions,useOptionDraft,type OptionRow,type Panel} from "./DictionaryOptions";
import {HanziEdit} from "./HanziEdit";
import {SpeechButtons,useVoice} from "./VoiceControls";

const listFields:Record<Panel,(keyof HanziCard)[]>={translation:[],synonym:["synonyms"],phrase:["phrases"],
  example:["examples"],association:["associations","associationOptions"]};

type CardListsProps={
  card:HanziCard;notebook:HanziNotebook;meaning:string;lesson?:boolean;
  onUpdate:(update:(card:HanziCard,notebook:HanziNotebook)=>HanziNotebook|undefined)=>boolean;
};

export function useHanziCardLists({card:savedCard,notebook:savedNotebook,meaning:savedMeaning,onUpdate,lesson=false}:CardListsProps) {
  const [generating,setGenerating]=useState(false);
  const [failure,setFailure]=useState("");
  const [recent,setRecent]=useState<Partial<Record<OptionKind,string[]>>>({});
  const {service}=useVoice();
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  const char=savedCard.char;

  const list=useOptionDraft<Panel,{card:HanziCard;notebook:HanziNotebook}>({card:savedCard,notebook:savedNotebook},({panel,original,value})=>onUpdate((current,latest)=>{
    let next=applyOptionFields(current,original.card,value.card,listFields[panel]);
    if (!next) return;
    if (panel!=="association") {
      const cached=value.card.optionBank?.[panel];
      if (cached && cached!==original.card.optionBank?.[panel]) next={...next,optionBank:{...next.optionBank,[panel]:cached}};
    }
    let updated=next===current ? latest : {...latest,cards:latest.cards.map(item=>item.id===current.id ? next : item)};
    const translation=value.notebook.translations?.[char];
    const oldTranslation=original.notebook.translations?.[char];
    if (panel==="translation" && translation!==oldTranslation) {
      if (latest.translations?.[char]!==oldTranslation || translation===undefined) return;
      updated={...updated,translations:{...updated.translations,[char]:translation}};
    }
    const bank=value.notebook.exampleBanks?.[char];
    const oldBank=original.notebook.exampleBanks?.[char];
    if (panel==="example" && bank && bank!==oldBank) {
      if (latest.exampleBanks?.[char]!==oldBank) return;
      updated={...updated,exampleBanks:{...updated.exampleBanks,[char]:bank}};
    }
    return updated;
  }));
  const draft=list.draft;
  const panel=draft?.panel ?? null;
  const card=draft ? {...applyOptionFields(savedCard,draft.original.card,draft.value.card,listFields[draft.panel]) ?? draft.value.card,
    optionBank:draft.value.card.optionBank} : savedCard;
  const notebook=panel==="example" && draft ? draft.value.notebook : savedNotebook;
  const meaning=(panel==="translation" ? draft?.value.notebook.translations?.[char] : undefined) ?? savedMeaning;
  function setPanel(next:Panel|null) {
    request.current?.abort();
    request.current=null;
    setGenerating(false);
    setFailure("");
    list.setPanel(next);
  }
  function updateList(update:(card:HanziCard,notebook:HanziNotebook)=>HanziNotebook|undefined) {
    return !!draft && list.update(draft.id,current=>{
      const notebook=update(current.card,current.notebook);
      const card=notebook?.cards.find(item=>item.id===current.card.id);
      return notebook && card ? {card,notebook} : undefined;
    });
  }
  function confirm() {
    if (!list.confirm()) return false;
    setPanel(null);
    return true;
  }
  const translations=meaning.split(",").map(text=>text.trim()).filter(Boolean);
  const selected:Record<OptionKind,string[]>={translation:translations,example:selectedExampleTexts(notebook,char,card.examples),synonym:card.synonyms ?? [],phrase:card.phrases ?? []};
  const kind=panel && panel!=="association" ? panel : null;
  const requestKey=kind==="phrase" ? phraseCacheKey("中文",char) : char;
  const cache=kind ? card.optionBank?.[kind] : undefined;
  const input:SuggestionRequest|null=kind && !(lesson && kind==="example" && selected.example.length && !cache) ? {action:"dictionary-suggestions",kind,term:char,source:"中文",native:"Русский",level:"B2",
    translations:translations.map(text=>text.slice(0,240)).slice(0,maxWordTranslations),examples:selected.example.map(text=>text.slice(0,600)).slice(0,maxWordExamples)} : null;
  function updateCard(update:(card:HanziCard)=>HanziCard,staged=false) {
    return (staged ? updateList : onUpdate)((current,value)=>({...value,cards:value.cards.map(item=>item.id===current.id ? update(current) : item)}));
  }
  const status=useDictionarySuggestions(input,cache?.key===requestKey || (lesson && !!kind && !!recent[kind]),(items,phraseDetails)=>{
    if (!kind) return false;
    if (lesson) setRecent(value=>({...value,[kind]:items}));
    return updateCard(current=>({...current,
      optionBank:{...current.optionBank,[kind]:{key:requestKey,phraseDetails,items:uniqueOptions([...items,...(current.optionBank?.[kind]?.items ?? [])])}},
    }),true);
  },JSON.stringify([card.id,draft?.id,kind,char]));
  const associations=activeAssociations(card,notebook.associationMode);
  const activeIds=new Set(associations.map(item=>item.id));
  const rows:OptionRow[]=[...card.associations.map(item=>({id:item.id,text:item.text,state:activeIds.has(item.id) ? "active" as const : "saved" as const})),
    ...(card.associationOptions ?? []).map(item=>({id:item.id,text:item.text,state:"available" as const}))];
  const writeMeaning=(value:HanziNotebook,text:string)=>({...value,translations:{...value.translations,[char]:text}});
  function saveAssociation(text:string,id?:string) {
    return (panel==="association" ? updateList : onUpdate)((current,value)=>{
      const cards=updateCardAssociation(value.cards,current.id,text,"Русский",id);
      return cards ? {...value,cards} : undefined;
    });
  }
  async function generateAssociations() {
    if (request.current) return;
    const controller=new AbortController();
    request.current=controller;setGenerating(true);setFailure("");
    try {
      const items=await service.hanziMnemonicOptions(char,meaning,card.pinyin,[...rows.map(item=>item.text)],controller.signal);
      if (!controller.signal.aborted && !updateCard(current=>replaceAssociationOptions(current,items,"Русский"),true)) setFailure("Не удалось сохранить варианты.");
    } catch {
      if (!controller.signal.aborted) setFailure("Не удалось получить ассоциации.");
    } finally {
      if (request.current===controller) {
        request.current=null;
        setGenerating(false);
      }
    }
  }
  const visible=(type:OptionKind,items:string[])=>type==="phrase" ? items.filter(text=>isStudyPhrase(text,"中文")) : items;
  function changeOption(type:OptionKind,text:string) {
    if (type==="phrase" && !isStudyPhrase(text,"中文")) return false;
    if (type==="synonym" && suggestionKey(text)===suggestionKey(char)) return false;
    return updateList((current,value)=>{
      const items=uniqueOptions([...(current.optionBank?.[type]?.items ?? []),text]);
      const next={...current,optionBank:{...current.optionBank,[type]:{...current.optionBank?.[type],key:current.optionBank?.[type]?.key ?? "",items}}};
      const currentBank=value.exampleBanks?.[char];
      if (type==="synonym") next.synonyms=toggleOption(current.synonyms ?? [],text);
      if (type==="phrase") next.phrases=toggleOption(current.phrases ?? [],text);
      const updated={...value,cards:value.cards.map(item=>item.id===current.id ? next : item)};
      if (type==="translation") return writeMeaning(updated,toggleOption((value.translations?.[char] ?? meaning).split(",").map(item=>item.trim()).filter(Boolean),text).join(", "));
      if (type!=="example") return updated;
      const choices=toggleOption(selectedExampleTexts(value,char,current.examples),text);
      const savedText=choices.find(item=>suggestionKey(item)===suggestionKey(text));
      const examples=currentBank?.items ?? [];
      const cached=examples.find(item=>suggestionKey(item.text)===suggestionKey(text));
      const newItems=savedText && !cached ? [...examples,{id:crypto.randomUUID(),text:savedText,translation:""}] : examples;
      const nextChoices=cached && savedText ? choices.map(item=>item===savedText ? cached.text : item) : choices;
      return {...updated,exampleBanks:{...value.exampleBanks,[char]:{
        active:nextChoices.includes(currentBank?.active ?? "") ? currentBank?.active : nextChoices[0],selected:nextChoices,items:newItems,
      }}};
    });
  }
  function editExample(text:string,replacement:string) {
    const key=suggestionKey(text), nextKey=suggestionKey(replacement);
    if (!nextKey) return false;
    return updateList((current,value)=>{
      if (text===replacement) return value;
      const currentBank=value.exampleBanks?.[char];
      const record=current.optionBank?.example;
      const selected=selectedExampleTexts(value,char,current.examples);
      const existing=[...selected,...(currentBank?.items.map(item=>item.text) ?? []),...(record?.items ?? [])];
      if (existing.some(item=>suggestionKey(item)!==key && suggestionKey(item)===nextKey)) return;
      const rename=(item:string)=>suggestionKey(item)===key ? replacement : item;
      return {...value,cards:value.cards.map(item=>item.id===current.id ? {...item,examples:item.examples?.map(rename),optionBank:{...item.optionBank,
        example:{key:record?.key ?? "",items:uniqueOptions([...(record?.items ?? []).map(rename),replacement])},
      }} : item),exampleBanks:{...value.exampleBanks,[char]:{
        active:currentBank?.active ? rename(currentBank.active) : undefined,selected:selected.map(rename),
        items:(currentBank?.items ?? []).map(item=>suggestionKey(item.text)===key ? {id:item.id,text:replacement,translation:""} : item),
      }}};
    });
  }
  function dropdown(type:OptionKind) {
    return kind===type && <DropdownList key={draft?.id} kind={type} onConfirm={confirm} onCancel={()=>setPanel(null)} rows={optionRows(visible(type,selected[type]),visible(type,uniqueOptions([...(cache?.items ?? []),...(lesson ? recent[type] ?? [] : [])])))}
      phraseLanguage={type==="phrase" ? "zh" : undefined} phraseDetails={cache?.phraseDetails}
      {...status} onEdit={type==="example" ? (row,text)=>editExample(row.text,text) : undefined} onToggle={row=>changeOption(type,row.text)} onAdd={text=>changeOption(type,text)}/>;
  }
  const associationList=panel==="association" && <DropdownList key={draft?.id} kind="association" onConfirm={confirm} onCancel={()=>setPanel(null)} rows={rows} busy={generating} error={failure}
      onGenerate={()=>void generateAssociations()} onAdd={saveAssociation}
      onText={row=>row.state==="active" || saveAssociation(row.text)}
      onToggle={row=>row.state==="available" ? saveAssociation(row.text) : updateList((_,value)=>({...value,cards:removeAssociation(value.cards,row.id)}))}/>;
  const examples=(speech=true)=>selected.example.map(text=>{
      const example=exampleFor(notebook,char,text);
      return <DictionaryExample key={text} id={`${card.id}-${text}`} text={text} language="zh" speech={speech}
        translation={example?.translation ?? ""} removed={example?.translationRemoved}
        onTranslation={(translation,manual)=>(panel==="example" ? updateList : onUpdate)((current,value)=>{
          if (!selectedExampleTexts(value,char,current.examples).includes(text)) return;
          const latest=exampleFor(value,char,text);
          if (!latest || (!manual && (latest.translation || (latest.translationRemoved && !example?.translationRemoved)))) return value;
          const updated={...editExampleTranslation(latest,translation),edited:manual};
          const currentBank=value.exampleBanks?.[char];
          return {...value,exampleBanks:{...value.exampleBanks,[char]:{...currentBank,
            items:[...(currentBank?.items ?? []).filter(item=>item.text!==text),updated],
          }}};
        })}/>;
    });
  return {panel,setPanel,card,translations,selected:{...selected,phrase:visible("phrase",selected.phrase)},associations,updateCard,updateList,writeMeaning,saveAssociation,
    dropdown,associationList,examples};
}

export function HanziDictionaryCard({card:savedCard,notebook:savedNotebook,meaning:savedMeaning,membership,onUpdate,onIdentity,onDelete,deleteLabel,onRetry}:{
  card:HanziCard;notebook:HanziNotebook;meaning:string;membership?:ReactNode;
  onUpdate:(update:(card:HanziCard,notebook:HanziNotebook)=>HanziNotebook|undefined)=>boolean;
  onIdentity:(text:string)=>boolean;onDelete:()=>void;deleteLabel:string;onRetry?:()=>void;
}) {
  const {panel,setPanel,card,translations,selected,associations,updateCard,updateList,writeMeaning,saveAssociation,
    dropdown,associationList,examples}=useHanziCardLists({card:savedCard,notebook:savedNotebook,meaning:savedMeaning,onUpdate});
  const char=card.char;
  return <article className="hanzi-saved-card lex-card">
    <div className="lex-heading">
      <div className="lex-spoken">
        <SpeechButtons id={`${card.id}-${char}`} text={char} language="zh" label="Произнести иероглиф" compact/>
        <div className="lex-identity">
          <strong className="hanzi-card-character" lang="zh-Hans"><button type="button" className="hanzi-example-text" onClick={()=>openFlash("zh",card.id)}>{char}</button><HanziEdit hideValue value={char} maxLength={48}
            label="Редактировать китайское слово" onSave={onIdentity}/></strong>
          <span className="lex-reading"><HanziEdit value={savedCard.pinyin} textTrigger maxLength={150} label="Редактировать пиньинь"
            placeholder="Добавить пиньинь" onSave={value=>updateCard(current=>({...current,pinyin:value.trim()}))}/></span>
        </div>
      </div>
      <button type="button" className="icon" aria-label={deleteLabel} title={deleteLabel} onClick={onDelete}><Trash2 size={17}/></button>
    </div>
    <div className="lex-translation">
      {translations.map((text,index)=><span key={`${text}-${index}`}><HanziEdit value={text} textTrigger label="Редактировать перевод" maxLength={240}
        onSave={value=>(panel==="translation" ? updateList : onUpdate)((_,current)=>{
          const next=value.trim();
          if (translations.some((item,i)=>i!==index && suggestionKey(item)===suggestionKey(next))) return;
          return writeMeaning(current,translations.map((item,i)=>i===index ? next : item).join(", "));
        })}/>{index<translations.length-1 ? ", " : ""}</span>)}
      {onRetry && <button type="button" className="icon" aria-label="Повторить загрузку данных написания" onClick={onRetry}><RefreshCw size={16}/></button>}
    </div>
    {dropdown("translation")}
    <CompactOptions items={selected.synonym}/>{dropdown("synonym")}
    {associations.map(item=><div className="lex-association" key={item.id}>
      <HanziEdit value={item.text} textTrigger multiline maxLength={1000} label="Редактировать сохранённую ассоциацию" onSave={text=>saveAssociation(text,item.id)}><Annotated text={item.text}/></HanziEdit>
    </div>)}
    {associationList}
    {examples()}
    {dropdown("example")}
    <CompactOptions items={selected.phrase}/>{dropdown("phrase")}
    <CardActions panel={panel} onPanel={setPanel} membership={membership} association/>
  </article>;
}
