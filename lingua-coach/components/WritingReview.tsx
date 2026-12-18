import {useEffect,useRef,useState} from "react";
import {Play} from "lucide-react";
import {type Point,type StrokeData} from "../lib/hanzi";
import type {Region} from "../lib/hanzi-structure";
import {review} from "../lib/writing-review";
import {HanziColorHints} from "./HanziColorHints";

export function Ink({lines,colors,step}:{lines:Point[][];colors?:string[];step?:number}){
 return <g transform="translate(0 900) scale(1 -1)" fill="none" strokeWidth={31} strokeLinecap="round" strokeLinejoin="round">
 {lines.map((path,i)=>{
 const pts=step===undefined?path:path.slice(0,Math.ceil(Math.min(1,Math.max(0,step-i))*path.length));
 return <polyline key={i} points={pts.map(p=>p.join(",")).join(" ")} stroke={colors?.[i]??"var(--text)"}/>
 })}
 </g>
}
export function useReplay(){
 const [step,set]=useState<number>();
 const frame=useRef(0);
 useEffect(()=>()=>cancelAnimationFrame(frame.current),[]);
 return {step,play:(count:number)=>{
 cancelAnimationFrame(frame.current);
 const start=performance.now();
 function tick(){
 const n=(performance.now()-start)/540;
 set(n<count?n:undefined);
 if(n<count)frame.current=requestAnimationFrame(tick);
 }
 tick();
 }};
}
export function WritingReview({data,lines,areas,retry,accept,close,auto=false}:{data:StrokeData;lines:Point[][];areas:Region[];retry:()=>void;close?:()=>void;accept:()=>void;auto?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal()},[]);
 const {step,play}=useReplay();
 const {errors,notes}=review(lines,data.medians,areas);
 const colors=data.medians.map((_,i)=>areas.find(a=>a.strokes.includes(i))?.color??"var(--green)");
 return <dialog className="modal writing-review" ref={ref} onCancel={close??accept}>
 <h2>Анализ письма</h2>
 <div className="review-grid">
 {[data.medians,lines].map((paths,i)=><div key={i}><strong>{i?"Ваша работа":"Образец"}</strong>
 <svg viewBox="0 0 1024 1024"><Ink lines={paths} colors={auto&&i?errors.map(e=>e?"var(--red)":"var(--green)"):colors} step={step}/></svg>
 Черты · {paths.length}</div>)}
 <button aria-label="Воспроизвести написание" onClick={()=>play(Math.max(lines.length,data.medians.length))}><Play size={16}/></button>
 </div>
 <HanziColorHints groups={[areas]}/>
 <p>{notes.join(" ")||"Порядок, направление и форма черт близки к образцу."}</p>
 <div className="analysis-actions"><button onClick={retry}>Улучшить</button><button onClick={accept}>{auto?"Вернуться":"Принять так"}</button></div>
 </dialog>
}
