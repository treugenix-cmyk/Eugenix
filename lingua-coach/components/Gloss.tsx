import {useEffect,useRef,useState} from "react";
import {componentMeaning} from "../lib/hanzi-structure";
import {useVoice} from "./VoiceControls";

const pending=new Map<string,Promise<string>>();
export function Gloss({symbol}:{symbol:string}){
 const {service}=useVoice();
 const element=useRef<HTMLSpanElement>(null);
 const [meaning,set]=useState(()=>componentMeaning(symbol));
 useEffect(()=>{
   if(meaning||!element.current)return;
   let current=true;
   const observer=new IntersectionObserver(entries=>{
     if(!entries.some(e=>e.isIntersecting))return;
     observer.disconnect();
     const key="lingua.radical.ru."+symbol;
     try{const saved=localStorage.getItem(key);if(saved){set(saved);return}}catch{}
     if(!pending.has(symbol))pending.set(symbol,service.suggestDictionary({action:"dictionary-suggestions",source:"中文",native:"Русский",level:"B2",kind:"translation",term:symbol,translations:[],examples:[]},new AbortController().signal)
     .then(result=>{
       const value=result.items.find(s=>/[а-яё]/i.test(s))??"";
       if(value)try{localStorage.setItem(key,value)}catch{}
       return value;
     }).catch(()=>"").finally(()=>pending.delete(symbol)));
     void pending.get(symbol)?.then(value=>{if(current)set(value)});
   });
   observer.observe(element.current);
   return ()=>{current=false;observer.disconnect()};
 },[symbol,service,meaning]);
 return <span ref={element} style={{display:"inline-block",minWidth:1}}>{meaning?" · "+meaning:""}</span>
}
export function Annotated({text}:{text:string}){
 return <>{text.split(/([\p{Script=Han}⺀-⿟])/u).map((part,i,pieces)=>{
 if(i%2===0||!part||/^\s*(?:[·—:=(–-]\s*)?[а-яё]/iu.test(pieces[i+1]??"")||pieces[i+1]===""&&pieces[i+2]||i>1&&!pieces[i-1])return part;
 return <span key={i+part}>{part}<Gloss symbol={part}/></span>
 })}</>
}
