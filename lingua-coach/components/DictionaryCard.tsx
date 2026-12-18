"use client";
import {openFlash} from "./Practice";

import {type ReactNode} from "react";
import {Trash2} from "lucide-react";
import {isStudyPhrase,phraseCacheKey,examplesOf,suggestionKey,translationsOf,type SuggestionRequest} from "../lib/dictionary-suggestions";
import {applyOptionFields,editExampleTranslation,toggleOption,uniqueOptions,type OptionKind} from "../lib/dictionary-options";
import {maxWordExamples,maxWordTranslations,type Settings,type Word} from "../lib/schema";
import {setWordTranslation,withWordExamples} from "../lib/vocabulary";
import {sessionLanguage} from "../lib/voice-config";
import {SpeechButtons} from "./VoiceControls";
import {lexicalOf,type EnglishDialect} from "../lib/english-lexical";
import {CardActions,CompactOptions,DictionaryExample,DropdownList,optionRows,useDictionarySuggestions,useOptionDraft} from "./DictionaryOptions";
import {HanziEdit} from "./HanziEdit";

const listFields:Record<OptionKind,(keyof Word)[]>={translation:["translation","translationDetails"],synonym:["savedSynonyms"],
  phrase:["phrases"],example:["example","examples","archivedExamples"]};

export function DictionaryCard({word:savedWord,settings,onDelete,deleteLabel,membership,onUpdate,lexical}:{
  word:Word;settings:Settings;onDelete:()=>void;deleteLabel?:string;membership?:ReactNode;
  onUpdate:(update:(value:Word)=>Word|undefined)=>boolean;
  lexical?:{dialect:EnglishDialect;failed:boolean;onRetry:()=>void};
}) {
  const list=useOptionDraft<OptionKind,Word>(savedWord,({original,value,panel})=>onUpdate(current=>{
    if (current.term!==original.term) return;
    const next=applyOptionFields(current,original,value,listFields[panel]);
    if (!next) return;
    const cached=value.optionBank?.[panel];
    return cached!==original.optionBank?.[panel] && cached
      ? {...next,optionBank:{...next.optionBank,[panel]:cached}} : next;
  }));
  const draft=list.draft;
  const kind=draft?.panel ?? null;
  const word=draft ? {...applyOptionFields(savedWord,draft.original,draft.value,listFields[draft.panel]) ?? draft.value,
    optionBank:draft.value.optionBank} : savedWord;
  const updateList=(update:(current:Word)=>Word|undefined)=>!!draft && list.update(draft.id,update);
  const lang=sessionLanguage(word.language);
  const termId=`dictionary-${word.id}`;
  const lexicalData=lexical && lexicalOf(word,lexical.dialect);
  const ipa=word.ipaOverride ?? lexicalData?.ipa ?? word.englishLexical?.ipa ?? "";
  const translations=translationsOf(word).flatMap(item=>item.kind==="translation" && !word.translationDetails ? item.text.split(",").map(text=>({...item,text:text.trim()})).filter(item=>item.text) : [item]);
  const examples=examplesOf(word);
  const selected:Record<OptionKind,string[]>={translation:translations.map(item=>item.text),example:examples.map(item=>item.text),synonym:word.savedSynonyms ?? [],phrase:word.phrases ?? []};
  const cacheKey=word.term;
  const requestKey=kind==="phrase" ? phraseCacheKey(word.language,word.term) : cacheKey;
  const record=kind ? word.optionBank?.[kind] : undefined;
  const useLexical=kind==="synonym" && !!lexical;
  const input:SuggestionRequest|null=kind && !useLexical ? {
    action:"dictionary-suggestions",kind,term:word.term,source:word.language,native:"Русский",level:settings.level,
    translations:selected.translation.slice(0,maxWordTranslations),examples:selected.example.slice(0,maxWordExamples),
  } : null;
  const status=useDictionarySuggestions(input,record?.key===requestKey,(items,phraseDetails)=>!!kind && updateList(current=>current.term===cacheKey ? {
    ...current,optionBank:{...current.optionBank,[kind]:{key:requestKey,phraseDetails,items:uniqueOptions([...items,...(current.optionBank?.[kind]?.items ?? [])])}},
  } : undefined),JSON.stringify([word.id,draft?.id,kind,cacheKey]));

  const visible=(type:OptionKind,items:string[])=>type==="phrase" ? items.filter(text=>isStudyPhrase(text,word.language)) : items;
  function changeOption(type:OptionKind,text:string) {
    if (type==="phrase" && !isStudyPhrase(text,word.language)) return false;
    if (type==="synonym" && suggestionKey(text)===suggestionKey(word.term)) return false;
    const key=suggestionKey(text);
    return updateList(current=>{
      if (current.term!==cacheKey) return;
      const currentExamples=examplesOf(current);
      const currentTranslations=translationsOf(current).flatMap(item=>!current.translationDetails ? item.text.split(",").map(text=>({...item,text:text.trim()})).filter(item=>item.text) : [item]);
      const currentSelected={translation:currentTranslations.map(item=>item.text),example:currentExamples.map(item=>item.text),synonym:current.savedSynonyms ?? [],phrase:current.phrases ?? []};
      const choices=toggleOption(currentSelected[type],text);
      const items=uniqueOptions([...(current.optionBank?.[type]?.items ?? []),text]);
      const next={...current,optionBank:{...current.optionBank,[type]:{...current.optionBank?.[type],key:current.optionBank?.[type]?.key ?? "",items}}};
      if (type==="synonym") return {...next,savedSynonyms:choices};
      if (type==="phrase") return {...next,phrases:choices};
      if (type==="translation") return setWordTranslation(next,{language:"ru",variants:choices.map(text=>currentTranslations.find(item=>suggestionKey(item.text)===suggestionKey(text)) ?? {text,kind:"translation"})});
      const active=currentExamples.find(item=>suggestionKey(item.text)===key);
      const archive=current.archivedExamples ?? [];
      return active ? withWordExamples({...next,archivedExamples:[...archive,active]},currentExamples.filter(item=>item!==active))
        : withWordExamples({...next,archivedExamples:archive.filter(item=>suggestionKey(item.text)!==key)},[...currentExamples,archive.find(item=>suggestionKey(item.text)===key) ?? {text,translation:""}]);
    });
  }

  function editExample(text:string,value:string) {
    const replacement=value.trim(),key=suggestionKey(text),nextKey=suggestionKey(replacement);
    return updateList(current=>{
      if (!nextKey || current.term!==cacheKey) return;
      const currentExamples=examplesOf(current);
      const archive=current.archivedExamples ?? [];
      const record=current.optionBank?.example;
      if ([...currentExamples.map(item=>item.text),...archive.map(item=>item.text),...(record?.items ?? [])].some(
        item=>suggestionKey(item)!==key && suggestionKey(item)===nextKey)) return;
      if (text===replacement) return current;
      const replace=(items:typeof currentExamples)=>items.map(item=>suggestionKey(item.text)===key ? {text:replacement,translation:""} : item);
      return withWordExamples({...current,archivedExamples:replace(archive),optionBank:{...current.optionBank,
        example:{key:record?.key ?? "",items:uniqueOptions([...(record?.items ?? []).filter(item=>suggestionKey(item)!==key),replacement])},
      }},replace(currentExamples));
    });
  }

  function dropdown(type:OptionKind) {
    if (kind!==type) return null;
    const suggested=uniqueOptions([...(record?.items ?? []),...(useLexical ? lexicalData?.synonyms ?? [] : [])]);
    return <DropdownList key={draft?.id} kind={type} onConfirm={list.confirm} onCancel={()=>list.setPanel(null)} rows={optionRows(visible(type,selected[type]),visible(type,suggested))} phraseLanguage={type==="phrase" ? lang : undefined} phraseDetails={record?.phraseDetails} {...status}
      error={status.error ?? (useLexical && lexical?.failed ? "Не удалось получить синонимы." : undefined)}
      retry={useLexical ? lexical?.onRetry : status.retry}
      onEdit={type==="example" ? (row,text)=>editExample(row.text,text) : undefined}
      onToggle={row=>changeOption(type,row.text)} onAdd={text=>changeOption(type,text)}/>;
  }

  return <article className="dictionary-card lex-card">
    <div className="lex-heading">
      <div className="lex-spoken">
        <SpeechButtons id={termId} text={word.term} language={lang} label="Озвучить слово" compact/>
        <div className="lex-identity">
          <strong><button type="button" className="hanzi-example-text" onClick={()=>openFlash("en",word.id)}>{word.term}</button><HanziEdit hideValue value={word.term} label="Редактировать слово" maxLength={120} onSave={value=>{
            const saved=onUpdate(current=>{
              const term=value.trim();
              return term===current.term ? current : {...current,term,ipaOverride:undefined,englishLexical:undefined,optionBank:undefined};
            });
            if (saved) list.setPanel(null);
            return saved;
          }}/></strong>
          {lexical && <span className="lex-reading"><HanziEdit value={ipa} label="Редактировать транскрипцию" placeholder="Добавить транскрипцию" textTrigger maxLength={250}
            onSave={value=>onUpdate(current=>({...current,ipaOverride:value.trim().replace(/^\/|\/$/g,"")}))}>{`/${ipa}/`}</HanziEdit></span>}
        </div>
      </div>
      <button type="button" className="icon" title={deleteLabel ?? "Удалить слово"} aria-label={deleteLabel ?? `Удалить ${word.term}`} onClick={onDelete}><Trash2 size={17}/></button>
    </div>
    {translations.length>0 && <div className="lex-translation">{translations.map((item,index)=><span key={item.text}>
      <HanziEdit value={item.text} label="Редактировать перевод" textTrigger maxLength={240} onSave={value=>(kind==="translation" ? updateList : onUpdate)(current=>{
        const text=value.trim();
        if (translations.some((entry,i)=>i!==index && suggestionKey(entry.text)===suggestionKey(text))) return;
        return setWordTranslation(current,{language:"ru",variants:translations.map((entry,i)=>i===index ? {...entry,text} : entry)});
      })}/>{index<translations.length-1 ? ", " : ""}
    </span>)}</div>}
    {dropdown("translation")}
    <CompactOptions items={selected.synonym}/>{dropdown("synonym")}
    {examples.map(example=><DictionaryExample key={JSON.stringify([word.term,example.text])} id={`${termId}-${example.text}`} text={example.text}
      language={lang} translation={example.translation} removed={example.translationRemoved}
      onTranslation={(value,manual)=>(kind==="example" ? updateList : onUpdate)(current=>{
        if (current.term!==cacheKey) return;
        const entries=examplesOf(current);
        if (!entries.some(item=>item.text===example.text)) return;
        return withWordExamples(current,entries.map(item=>item.text===example.text && (manual || (!item.translation && (!item.translationRemoved || example.translationRemoved)))
          ? editExampleTranslation(item,value) : item));
      })}/>)}
    {dropdown("example")}
    <CompactOptions items={visible("phrase",selected.phrase)}/>{dropdown("phrase")}
    <CardActions panel={kind} onPanel={next=>list.setPanel(next==="association" ? null : next)} membership={membership}/>
  </article>;
}
