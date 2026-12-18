"use client";
import {useEffect,useRef,useState} from "react";
import {Check,RotateCw,X} from "lucide-react";
import {SpeechButtons,useVoice} from "./VoiceControls";
import {shuffled,type Store} from "../lib/session";
import {emptyCardSets,selectCards,type SetLanguage} from "../lib/card-sets";
import {examplesOf,translationsOf} from "../lib/dictionary-suggestions";
import {exampleFor,selectedExampleTexts} from "../lib/hanzi-examples";
import {BookHeading} from "./ExerciseIcons";
import {ExerciseSetPicker} from "./ExerciseSetPicker";
const labels={lesson:"Китайское обучение",test:"Китайский тест",en:"Английские словарные карточки",zh:"Китайские словарные карточки",flash:"Флешкарточки"};
export function pref(key:string){
 try{return localStorage.getItem("lingua.practice."+key)??""}catch{return ""}
}
function save(key:string,value:string){localStorage.setItem("lingua.practice."+key,value)}
export function PracticeSettings(){
 return <section className="surface practice-options">
 <label>Режим обучения иероглифам<select defaultValue={pref("mode")||"guided"} onChange={e=>save("mode",e.target.value)}><option value="free">Свободное написание</option><option value="guided">Корректировка</option></select></label>
 <label>Генерация словосочетаний<textarea rows={3} maxLength={1200} defaultValue={pref("prompt")} placeholder="По умолчанию — больше конструкций с предлогами" onChange={e=>save("prompt",e.target.value)}/></label>
 <strong>Автоматическое озвучивание при открытии</strong>
 {Object.entries(labels).map(([key,title])=><label key={key}>{title}<input type="checkbox" defaultChecked={!!pref(key)} onChange={e=>save(key,e.target.checked?"1":"")}/></label>)}
 </section>
}
export function AutoWord({mode,text,lang,active=true}:{mode:keyof typeof labels;text:string;lang:string;active?:boolean}){
 useAutoWord(mode,text,lang,active);return null;
}
export function useAutoWord(mode:keyof typeof labels,text:string,lang:string,active:boolean){
 const {service}=useVoice();
 useEffect(()=>{
 if(!active||!pref(mode)||!text)return;
 const t=setTimeout(()=>void service.speakText("auto-"+mode,text,lang),100);
 return ()=>clearTimeout(t);
 },[service,mode,text,lang,active]);
}
export function FlashIcon({size}:{size:number}){
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M8 19 5 20 1 5 14 2 15 6"/><rect x="8" y="6" width="14" height="16" rx="2"/><path d="M12 18 15 10 18 18 M13 15H17"/></svg>
}
export type Start={lang:SetLanguage;id?:string;set?:string};
export function openFlash(lang:SetLanguage,id:string){window.dispatchEvent(new CustomEvent("lingua-flash",{detail:{lang,id}}))}
export function Flash({store,start}:{store:Store;start:Start}){
 const [lang,change]=useState(start.lang);
 const [ids,choose]=useState<string[]>(start.set?[start.set]:[]);
 const [first,setFirst]=useState(start.id);
 const [round,restart]=useState(0);
 const sets=store.cardSets??emptyCardSets;
 const cards=lang==="en"?store.vocabulary.filter(w=>w.language==="English").map(w=>({id:w.id,text:w.term,reading:w.ipaOverride||w.englishLexical?.ipa,lines:[translationsOf(w).map(t=>t.text).join(", "),...(w.savedSynonyms??[]),...(w.phrases??[]),...examplesOf(w).map(e=>[e.text,e.translation].filter(Boolean).join(" — "))]})):
 (store.hanziNotebook?.cards??[]).map(c=>({id:c.id,text:c.char,reading:c.pinyin,lines:[store.hanziNotebook?.translations?.[c.char]||c.meaning,...c.associations.map(a=>a.text),...selectedExampleTexts(store.hanziNotebook!,c.char,c.examples).map(text=>[text,exampleFor(store.hanziNotebook!,c.char,text)?.translation].filter(Boolean).join(" — ")),...(c.synonyms??[]),...(c.phrases??[])]}));
 return <section className="surface practice-options">
 <div className="flash-head"><BookHeading title="" language={lang} onLanguage={value=>{if(value!==lang){change(value);choose([]);setFirst(undefined)}}}/>
 <ExerciseSetPicker language={lang} data={sets} value={ids} onApply={value=>{choose(value);setFirst(undefined)}}/></div>
 <Deck key={JSON.stringify([lang,ids,round])} lang={lang} cards={ids.length?selectCards(cards,sets,lang,ids):cards} first={first} limit={ids.length?cards.length:store.settings.tasks} repeat={()=>restart(round+1)}/>
 </section>
}
function Deck({cards,first,lang,limit,repeat}:{cards:{id:string;text:string;reading?:string;lines:unknown[]}[];first?:string;lang:string;limit:number;repeat:()=>void}){
 const [order]=useState(()=>shuffled(cards.map(c=>c.id)).sort((a,b)=>Number(b===first)-Number(a===first)).slice(0,limit));
 const index=new Map(cards.map(c=>[c.id,c]));
 const queue=order.flatMap(id=>index.get(id)??[]);
 const [i,advance]=useState(0),[known,score]=useState(0),[back,flip]=useState(false),[reading,show]=useState(false);
 const touch=useRef(0);
 const card=queue[i];
 function rate(ok:boolean){score(known+Number(ok));advance(i+1);flip(false);show(false)}
 if(!queue.length)return <p>Нет карточек для тренировки.</p>;
 if(!card)return <><strong>Знаю {known} из {queue.length}</strong><button className="button primary" onClick={repeat}>Повторить</button></>;
 return <>
 <AutoWord key={card.id} text={card.text} lang={lang} mode="flash"/>
 <strong style={{textAlign:"center"}}>{i+1} из {queue.length}</strong><progress style={{width:"100%",accentColor:"var(--green)"}} value={i+1} max={queue.length}/>
 <div className="flash-face" onTouchStart={e=>touch.current=e.touches[0].clientX} onTouchEnd={e=>{const d=e.changedTouches[0].clientX-touch.current;if(Math.abs(d)>65)rate(d>0)}} onClick={()=>flip(!back)}>
 <h2><span onClick={e=>e.stopPropagation()}><SpeechButtons compact text={card.text} language={lang} id={"flash-"+card.id}/></span>{card.text}</h2>
 {card.reading&&<button className="button" onClick={e=>{e.stopPropagation();show(!reading)}}>{reading||back?card.reading:lang==="zh"?"Показать пиньинь":"Показать транскрипцию"}</button>}
 {back?card.lines.map((s,k)=>typeof s==="string"&&s?<p key={k}>{s}</p>:null):<small>Нажмите, чтобы перевернуть</small>}
 </div>
 <div className="flash-actions"><button onClick={()=>rate(false)}><X/>Не знаю</button><button onClick={()=>flip(!back)}><RotateCw/>Перевернуть</button><button onClick={()=>rate(true)}><Check/>Знаю</button></div>
 </>
}
