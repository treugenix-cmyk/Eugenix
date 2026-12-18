"use client";
import type {Snapshot,Navigation} from "./HanziLessonWriting";
import {Annotated} from "./Gloss";
import {AutoWord,pref} from "./Practice";

import {ExerciseIcon} from "./ExerciseIcons";
import {ExerciseSummary} from "./ExerciseSummary";
import {HanziColorHints} from "./HanziColorHints";
import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, Languages, Lightbulb, Palette } from "lucide-react";
import { characters, gloss, hanziCategories, type HanziLesson, type HanziProgress, type StrokeError } from "../lib/hanzi";
import { type HanziCard, type HanziNotebook } from "../lib/hanzi-mnemonics";
import type { Settings } from "../lib/schema";
import { SpeechButtons, useVoice } from "./VoiceControls";
import { HanziCollection } from "./HanziAssociations";

import { HanziTest } from "./HanziTest";
import { HanziImport } from "./HanziImport";
import { mergeHanziImport } from "../lib/hanzi-import";
import { isCatalogCharacter, testItems, type TestItem } from "../lib/hanzi-test";
import { loadCharacter, loadStructures } from "../lib/hanzi-data";
import { type Structure } from "../lib/hanzi-structure";
import {ExerciseSetPicker} from "./ExerciseSetPicker";
import {shuffled} from "../lib/session";
import {CardMembership} from "./CardSets";
import {selectCards,selection,type CardSets,type StudyMode} from "../lib/card-sets";
import {useHanziCardLists} from "./HanziDictionaryCard";
import {HanziLessonWriting,type WritingEvent} from "./HanziLessonWriting";

import type {Panel} from "./DictionaryOptions";

type LessonEvent = "failed"|"demonstrated"|"guided"|"memory"|"restart"|StrokeError;

type UpdateNotebook=(change:(notebook:HanziNotebook,progress:HanziProgress)=>{notebook:HanziNotebook;progress:HanziProgress},requirePersistence?:boolean)=>boolean;
type TrainerProps={native:Settings["native"];notebook:HanziNotebook;onChange:UpdateNotebook};

function updateProgress(progress:HanziProgress,char:string,event:LessonEvent):HanziProgress {
  if (event==="restart" || event==="demonstrated") return progress;
  const old=progress[char];
  const guided=event==="guided";
  const memory=event==="memory";
  const successes=(old?.successes ?? 0)+Number(memory);
  const errors={...old?.errors};
  if (!guided && !memory && event!=="failed") errors[event]=(errors[event] ?? 0)+1;
  return {...progress,[char]:{
    attempts:(old?.attempts ?? 0)+1,successes,errors,last:new Date().toISOString(),
    guidedSuccesses:(old?.guidedSuccesses ?? 0)+Number(guided),
    memorySuccesses:(old?.memorySuccesses ?? 0)+Number(memory),
    status:event==="failed"?"learning":event==="memory"&&pref("mode")==="free"?"mastered":successes>=3 ? "mastered" : successes ? "practiced" : "learning",
  }};
}

type CardUpdate=(card:HanziCard,update:(card:HanziCard,notebook:HanziNotebook)=>HanziNotebook|undefined)=>boolean;
type LessonControls=(card:HanziCard,panel:Panel|null,select:(panel:Panel|null)=>void)=>ReactNode;

const lessonHintControls=[
  ["translation","Показать перевод слова",Languages],
  ["color","Цветовые подсказки",Palette],
  ["association","Показать ассоциацию",Lightbulb],
  ["example","Показать примеры",BookOpen],
] as const;
type LessonHints=Record<(typeof lessonHintControls)[number][0],boolean>;

function LessonWord({nav,item,card,notebook,toolbar,controls,structures,glyph,stage,hints,onHint,onUpdate,record,onAdvance,previous,next}:{
  nav:Navigation;item:TestItem;card:HanziCard;notebook:HanziNotebook;toolbar:()=>ReactNode;controls:LessonControls;structures:Record<string,Structure>;
  glyph:number;stage:HanziLesson["stage"];hints:LessonHints;onHint:(key:keyof LessonHints)=>void;onUpdate:CardUpdate;
  record:(event:WritingEvent)=>void;onAdvance:()=>void;previous?:()=>void;next?:()=>void;
}) {
  const lists=useHanziCardLists({card,notebook,meaning:item.meaning,lesson:true,onUpdate:update=>onUpdate(card,update)});
  const chars=[...item.text];
  return <>
    {toolbar()}
    <div className="hanzi-lesson hanzi-lesson-word">
      {lists.dropdown("translation")}
      {lists.associationList}
      {lists.dropdown("example")}
      <HanziLessonWriting nav={nav} key={glyph} glyph={chars[glyph]} structure={structures[chars[glyph]]} stage={stage}
        colors={hints.color} settings={notebook.testSettings} onEvent={record} onAdvance={onAdvance} previous={previous} next={next}
        controls={controls(card,lists.panel,lists.setPanel)}
        info={(regions,complete)=><div className="hanzi-lesson-info"><div className="hanzi-lesson-content">
          <div className="hanzi-lesson-reading">
            <AutoWord mode="lesson" text={item.text} lang="zh"/><SpeechButtons id={`hanzi-lesson-${item.id}`} text={item.text} language="zh" label="Произнести слово" compact/>
            <div className="hanzi-slots" lang="zh-Hans">
              {chars.map((char,index)=><span key={index} data-active={index===glyph && !complete}
                data-filled={index<glyph || (index===glyph && complete)}>{char}</span>)}
            </div>
            <strong lang="zh-Latn">{item.pinyin}</strong>
          </div>
          {hints.translation && lists.translations.length>0 && <div className="hanzi-lesson-translation">{lists.translations.join(", ")}</div>}
          <HanziColorHints groups={[regions]}/>
          {hints.association && lists.associations.map(association=><p className="lex-association" key={association.id}><Annotated text={association.text}/></p>)}
          <div hidden={!hints.example}>{lists.examples()}</div>
        </div></div>}
        hints={<div className="hanzi-lesson-hints">
          {lessonHintControls.map(([key,label,Icon])=><button type="button" className="hanzi-lesson-toggle" role="switch" aria-checked={hints[key]}
            key={key} aria-label={label} onClick={()=>onHint(key)}><Icon size={18}/><span aria-hidden="true"/></button>)}
        </div>}/>
    </div>
  </>;
}

function Lesson({items:visibleItems,structures,notebook,onChange,toolbar,controls,hints,onHint,onUpdate,onRepeat,practice=false}:Omit<TrainerProps,"native"> & {
  onRepeat:()=>void;practice?:boolean;items:TestItem[];structures:Record<string,Structure>;toolbar:()=>ReactNode;controls:LessonControls;hints:LessonHints;onHint:(key:keyof LessonHints)=>void;onUpdate:CardUpdate;
}) {
  const {service}=useVoice();
  const [started]=useState(Date.now);
  const [showSummary,setShowSummary]=useState(true);
  const [currentItem,setCurrentItem]=useState<TestItem>();
  const items=currentItem && !visibleItems.some(item=>item.id===currentItem.id) && !notebook.cardLesson?.completed.includes(currentItem.id) &&
    (notebook.cardLesson?.id===currentItem.id || notebook.cardLesson?.id===undefined) ? [currentItem,...visibleItems] : visibleItems;
  const legacy=Object.entries(notebook.lessons).flatMap(([category,lesson])=>{
    const char=hanziCategories[category as keyof typeof hanziCategories][lesson.index];
    const item=items.find(item=>item.text===char);
    return item ? [{id:item.id,stage:lesson.stage}] : [];
  })[0];
  const saved=notebook.cardLesson ?? {
    id:legacy?.id,stage:legacy?.stage ?? "study",
    completed:items.filter(item=>Object.entries(notebook.lessons).some(([category,lesson])=>{
      const sequence=hanziCategories[category as keyof typeof hanziCategories];
      return (lesson.completed ?? []).some(index=>sequence[index]===item.text);
    })).map(item=>item.id),
  };
  const done=saved.completed.filter(id=>items.some(item=>item.id===id));
  const [selection,setSelection]=useState<{checkpoint:typeof saved.id;id:string}>();
  const item=items.find(item=>item.id===saved.id)
    ?? (selection?.checkpoint===saved.id ? items.find(item=>item.id===selection?.id && !done.includes(item.id)) : undefined)
    ?? items.find(item=>!done.includes(item.id));
  if (item && selection?.id!==item.id) {
    setSelection({checkpoint:saved.id,id:item.id});
    setCurrentItem(item);
  }
  const index=items.findIndex(entry=>entry.id===item?.id);
  const [finishing,setFinishing]=useState<{id:string;glyph:number}>();
  const visible=items.find(item=>item.id===finishing?.id) ?? item;
  const word=notebook.cards.find(card=>card.id===visible?.id);
  const length=visible ? [...visible.text].length : 0;
  const checkpointGlyph=notebook.cardLesson?.glyph;
  const glyph=finishing?.id===visible?.id ? finishing?.glyph ?? 0
    : saved.id===visible?.id ? Math.min(checkpointGlyph ?? 0,Math.max(0,length-1)) : 0;
  const stage=saved.id===visible?.id && (checkpointGlyph!==undefined || length===1) ? saved.stage : "study";

  const [history]=useState(()=>{
    const map=new Map<string,Snapshot & {hints:LessonHints}>();
    if(item && saved.id===item.id)for(let i=0;i<glyph;i++)map.set(JSON.stringify([item.id,item.text,i]),{phase:"complete",accepted:0,errors:0,checked:false,lines:[],hints});
    return map;
  });
  const key=(i:number,g:number)=>JSON.stringify([items[i]?.id,items[i]?.text,g]);
  function move(to:number,target=0) {
    const old=history.get(key(to,target));
    if(old)for(const k of Object.keys(hints) as (keyof LessonHints)[])if(old.hints[k]!==hints[k])onHint(k);
    service.stopSpeech();
    service.unlockAudio();
    setFinishing(undefined);
    onChange((current,progress)=>({notebook:{...current,cardLesson:{id:items[to]?.id,glyph:target,stage:old?.phase==="memory"?"memory":"study",completed:current.cardLesson?.completed ?? saved.completed}},progress}));
  }
  function record(event:WritingEvent) {
    if (!visible) return;
    const card=visible;
    // A user can jump over unfinished glyphs or return to an earlier one.
    const next=event==="memory" ? Array.from({length:Math.max(0,length-1)},(_,i)=>(glyph+i+1)%length)
      .find(position=>history.get(key(index,position))?.phase!=="complete") : undefined;
    const wordDone=event==="memory" && next===undefined;
    if(event==="memory")setFinishing({id:card.id,glyph});
    onChange((current,progress)=>{
      const checkpoint=current.cardLesson ?? saved;
      if (!(practice && !current.cards.length) && !current.cards.some(item=>item.id===card.id && item.char===card.text)) return {notebook:current,progress};
      if (checkpoint.id===card.id && (current.cardLesson?.glyph ?? 0)!==glyph) return {notebook:current,progress};
      const completed=wordDone ? [...new Set([...checkpoint.completed,card.id])] : checkpoint.completed;
      const id=wordDone ? [...items.slice(index+1),...items.slice(0,index)].find(item=>!completed.includes(item.id))?.id : card.id;
      const newStage=event==="memory" ? "study" : event==="guided" ? "memory" : event==="demonstrated" ? "guided" : stage;
      return {notebook:{...current,cardLesson:{id,glyph:wordDone ? 0 : next ?? glyph,stage:newStage,completed}},
        progress:updateProgress(progress,[...card.text][glyph],event)};
    });
  }
  const currentIndex=items.findIndex(item=>item.id===visible?.id);
  if (visible && word) return <LessonWord key={visible.id+visible.text} item={visible} card={word} notebook={notebook}
    toolbar={toolbar} controls={controls} structures={structures} glyph={glyph} stage={stage} hints={hints} onHint={onHint} onUpdate={onUpdate} record={record}
    onAdvance={()=>setFinishing(undefined)}
    nav={{snapshot:history.get(key(currentIndex,glyph)),save:snapshot=>history.set(key(currentIndex,glyph),{...snapshot,hints}),
      prevWord:currentIndex>0?()=>move(currentIndex-1):undefined,nextWord:currentIndex<items.length-1?()=>move(currentIndex+1):undefined}}
    previous={glyph>0?()=>move(currentIndex,glyph-1):currentIndex>0?()=>move(currentIndex-1,[...items[currentIndex-1].text].length-1):undefined}
    next={glyph+1<length?()=>move(currentIndex,glyph+1):currentIndex<items.length-1?()=>move(currentIndex+1):undefined}/>;
  return <>{toolbar()}{!items.length && <p>В выбранных наборах нет слов для обучения.</p>}{showSummary && done.length>0 && <ExerciseSummary started={started} done={done.length} total={items.length}
    onRepeat={onRepeat} onFinish={()=>setShowSummary(false)}/>}</>;
}

export function HanziTrainer({native,notebook,onChange,view,onOpenCollection,sets,onMembership,onFilter,mode,setMode,collectionSet,onExclude,onImportCards,header,onOpenImport,runId}:TrainerProps & {
  view:"lesson"|"collection"|null;onOpenCollection:()=>void;
  sets:CardSets;onMembership:(id:string,ids:string[])=>void;onFilter:(mode:StudyMode,ids:string[])=>void;
  header?:ReactNode;onOpenImport?:()=>void;runId:number;
  mode:"lesson"|"test";setMode:(mode:"lesson"|"test")=>void;collectionSet?:string;onExclude?:(id:string)=>void;
  onImportCards:(rows:Parameters<typeof mergeHanziImport>[1],merge:boolean,ids:string[])=>boolean;
}) {
  const {service}=useVoice();
  const [importing,setImporting]=useState(false);
  const [hints,setHints]=useState<LessonHints>({translation:true,color:true,association:true,example:true});
  useEffect(()=>{
    const key="lingua-coach-lesson-colors";
    try {
      const enabled=localStorage.getItem(key)!=="off";
      queueMicrotask(()=>setHints(value=>({...value,color:enabled})));
    } catch {}
  },[]);
  function toggleLessonHint(key:keyof LessonHints) {
    const enabled=!hints[key];
    if (key==="color") {
      try {localStorage.setItem("lingua-coach-lesson-colors",enabled ? "on" : "off");} catch {}
    }
    setHints(value=>({...value,[key]:enabled}));
  }

  const lessonVisible=view==="lesson" && mode==="lesson";
  const testVisible=view==="lesson" && mode==="test";
  const lessonSelection=selection(sets,"zh","lesson").filter(id=>sets.sets.some(set=>set.language==="zh" && set.id===id));
  const testSelection=selection(sets,"zh","test").filter(id=>sets.sets.some(set=>set.language==="zh" && set.id===id));
  const modeSelection=mode==="lesson" ? lessonSelection : testSelection;
  const [fallbackGlyphs]=useState(()=>shuffled(hanziCategories.single).slice(0,3));
  const practice=!notebook.cards.length && view==="lesson" && !modeSelection.length;
  const practiceCards:HanziCard[]=practice ? fallbackGlyphs.map(char=>({
    id:`practice:${char}`,char,pinyin:characters[char].pinyin,language:"Русский",
    meaning:gloss(char,"Русский"),parts:characters[char].parts,associations:[],savedAt:"",
  })) : notebook.cards;
  const [glyphStatus,setGlyphStatus]=useState<Record<string,"ready"|"missing">>({});
  const [structures,setStructures]=useState<Record<string,Structure>>({});
  const [retry,setRetry]=useState(0);
  const glyphKey=[...new Set(practiceCards.flatMap(card=>[...card.char]))].sort().join("");
  useEffect(()=>{
    if (!glyphKey) return;
    let alive=true;
    void loadStructures().then(value=>{if (alive) setStructures(value);},()=>{});
    for (const glyph of glyphKey) {
      void loadCharacter(glyph).then(
        ()=>{if (alive) setGlyphStatus(value=>({...value,[glyph]:"ready"}));},
        ()=>{if (alive) setGlyphStatus(value=>({...value,[glyph]:"missing"}));},
      );
    }
    return ()=>{alive=false;};
  },[glyphKey,retry]);
  const available=testItems(practiceCards,notebook.translations,notebook.associationMode).filter(item=>[...item.text].every(glyph=>glyphStatus[glyph]==="ready"));
  const [lessonRepeat,setLessonRepeat]=useState(0);
  const lessonKey=JSON.stringify([runId,lessonRepeat]);
  const [order,setOrder]=useState<{key:string;ids:string[]}>({key:"",ids:[]});
  const orderKey=JSON.stringify([glyphKey,runId,lessonRepeat]);
  if(order.key!==orderKey) setOrder({key:orderKey,ids:shuffled(practiceCards.map(card=>card.id))});
  const sorted=(items:TestItem[],ids:string[])=>ids.length ? items : [...items].sort((a,b)=>order.ids.indexOf(a.id)-order.ids.indexOf(b.id));
  const [roster,setRoster]=useState<{key:string;ids:Set<string>}>();
  const lessonCards=roster?.key===lessonKey ? available.filter(card=>roster.ids.has(card.id)) :
    sorted(selectCards(available,sets,"zh",lessonSelection.length ? lessonSelection : ["all"]),lessonSelection);
  const testCards=sorted(selectCards(available,sets,"zh",testSelection.length ? testSelection : ["all"]),testSelection);
  const filteredLesson=selectCards(notebook.cards,sets,"zh",lessonSelection.length ? lessonSelection : ["all"]);
  function repeatLesson() {
    const ids=new Set(lessonCards.map(card=>card.id));
    onChange((current,progress)=>({notebook:{...current,cardLesson:{stage:"study",completed:current.cardLesson?.completed.filter(id=>!ids.has(id)) ?? []}},progress}));
    setLessonRepeat(value=>value+1);
  }
  const status=!practiceCards.length ? <div className="hanzi-summary">
    <p>Добавьте слова в раздел «Ассоциации», чтобы начать обучение.</p>
    <button type="button" className="button" onClick={onOpenCollection}>Ассоциации</button>
  </div> : [...glyphKey].some(glyph=>!glyphStatus[glyph]) ? <p role="status">Загружаем данные написания…</p>
    : <div className="hanzi-summary">
      <p>Для сохранённых карточек данные написания недоступны.</p>
      <button type="button" className="button" onClick={()=>setRetry(value=>value+1)}>Повторить загрузку</button>
    </div>;
  const updateSharedCard:CardUpdate=(original,update)=>{
    let valid=false;
    const saved=onChange((current,progress)=>{
      const card=current.cards.find(item=>item.id===original.id && item.char===original.char);
      const next=card && update(card,current);
      valid=!!next;
      return {notebook:next ?? current,progress};
    },true);
    return saved && valid;
  };
  const toolbar=()=><div className="hanzi-mode" data-lesson={mode==="lesson"} aria-label="Режим тренажёра">
    <div className="hanzi-mode-switch"><button type="button" className="button" aria-pressed={mode==="lesson"} onClick={()=>{if (mode!=="lesson") {service.stopSpeech();setMode("lesson");}}}><ExerciseIcon kind="lesson"/>Обучение</button>
    <button type="button" className="button" aria-pressed={mode==="test"} onClick={()=>{if (mode!=="test") {service.stopSpeech();setMode("test");}}}><ExerciseIcon kind="test"/>Тест</button></div>
    <ExerciseSetPicker data={sets} language="zh" value={modeSelection}
      onApply={ids=>{setRoster(undefined);onFilter(mode,ids);}}/>
  </div>;
  const controls:LessonControls=(card,panel,select)=>practice ? null : <div className="hanzi-lesson-controls">
    <CardMembership data={sets} language="zh" id={card.id} iconOnly showCount onApply={ids=>{
      if (roster?.key!==lessonKey) setRoster({key:lessonKey,ids:new Set(filteredLesson.map(item=>item.id))});
      onMembership(card.id,ids);
    }}/>
    {([["association","Ассоциации",Lightbulb],["example","Примеры",BookOpen],["translation","Переводы",Languages]] as const)
      .map(([kind,label,Icon])=><button key={kind} type="button" className="icon hanzi-lesson-list-button" aria-label={label} title={label}
        aria-expanded={panel===kind} onClick={()=>select(panel===kind ? null : kind)}><Icon size={18}/></button>)}
  </div>;
  return <section className="surface hanzi-trainer" aria-label="Китайские иероглифы" hidden={!view}>
    {view==="lesson" && (mode==="test" || !available.length) && toolbar()}
    {lessonVisible && (!practiceCards.length || (practiceCards.length>0 && !available.length) ? status : !lessonCards.length && <p>{lessonSelection.length ? "В выбранных наборах нет слов для обучения" : "Выберите набор или все слова."}</p>)}
    {lessonVisible && !!available.length && <Lesson key={lessonKey} notebook={practice ? {...notebook,cards:practiceCards} : notebook} onChange={onChange} practice={practice}
      onRepeat={repeatLesson} items={lessonCards} structures={structures} toolbar={toolbar} controls={controls} hints={hints} onHint={toggleLessonHint} onUpdate={updateSharedCard}/>}
    {mode==="test" && <div className="hanzi-lesson" hidden={!testVisible}>
      {!practiceCards.length || (practiceCards.length>0 && !available.length) ? status : <HanziTest key={runId} items={testCards} randomOrder={!testSelection.length} settings={notebook.testSettings} visible={testVisible} structures={structures}
        onResult={result=>onChange((current,progress)=>({notebook:{...current,testResults:[...(current.testResults ?? []),result]},progress}))}/>}
    </div>}
    {view==="collection" && !importing && <HanziCollection key={collectionSet ?? "all"} cards={collectionSet ? selectCards(notebook.cards,sets,"zh",[collectionSet]) : notebook.cards}
      onExclude={onExclude} membership={card=><CardMembership iconOnly showCount data={sets} language="zh" id={card.id} onApply={ids=>onMembership(card.id,ids)}/>} native={native}
      notebook={notebook} canPractice={char=>available.some(item=>item.text===char)}
      onUpdate={updateSharedCard}
      onIdentity={(id,value)=>{
        const saved=onChange((current,progress)=>{
          const card=current.cards.find(item=>item.id===id);
          if (!card || card.char===value || current.cards.some(item=>item.char===value)) return {notebook:current,progress};
          const previousBank=current.exampleBanks?.[card.char];
          const previousMeaning=current.translations?.[card.char];
          const parts=isCatalogCharacter(value) ? characters[value].parts : [];
          const exampleBanks={...current.exampleBanks};
          if (previousBank) {
            const items=new Map(exampleBanks[value]?.items.map(item=>[item.text,item]));
            for (const item of previousBank.items) items.set(item.text,item);
            exampleBanks[value]={active:previousBank.active ?? card.examples?.[0] ?? exampleBanks[value]?.active,selected:previousBank.selected,items:[...items.values()]};
            delete exampleBanks[card.char];
          }
          const translations={...current.translations};
          if (previousMeaning) {
            translations[value]=previousMeaning;
            delete translations[card.char];
          }
          return {notebook:{...current,cards:current.cards.map(item=>item.id===id ? {...item,char:value,parts,optionBank:undefined} : item),exampleBanks,translations},progress};
        },true);
        if (saved) service.stopSpeech();
        return saved;
      }}
      onDeleteCard={id=>onChange((current,progress)=>({notebook:{...current,cards:current.cards.filter(card=>card.id!==id)},progress}))}
      header={header} translations={notebook.translations ?? {}} onImport={onOpenImport ?? (()=>setImporting(true))}
      onRetryWriting={[...glyphKey].some(glyph=>glyphStatus[glyph]==="missing") ? ()=>setRetry(value=>value+1) : undefined}/>}
    {view==="collection" && importing && <HanziImport notebook={notebook} sets={sets} onBack={()=>setImporting(false)} onImport={(rows,merge,ids)=>{
      if (!onImportCards(rows,merge,ids)) return false;
      setImporting(false);
      return true;
    }}/>}
  </section>;
}
