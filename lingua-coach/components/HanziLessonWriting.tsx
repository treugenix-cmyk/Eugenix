"use client";

import {Ink,useReplay,WritingReview} from "./WritingReview";
import {pref} from "./Practice";
import {ArrowLeft,ArrowRight,Eye,ChevronsLeft,ChevronsRight,Search,GraduationCap,X,Check} from "lucide-react";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {checkStroke,type HanziLesson,type Point,type StrokeError} from "../lib/hanzi";
import {afterDemonstration,lessonColors,lessonWritingPhase,type GlyphPhase} from "../lib/hanzi-lesson-cycle";
import {defaultTestSettings,mistakeStep,STROKE_ERROR_MS,type TestSettings} from "../lib/hanzi-test";
import {resolveStructure,type Region,type Structure} from "../lib/hanzi-structure";
import {StrokeBoard,useStrokeData} from "./HanziBoard";

export type Snapshot={phase:GlyphPhase;accepted:number;errors:number;lines:Point[][];checked:boolean};
export type Navigation={snapshot?:Snapshot;save:(state:Snapshot)=>void;prevWord?:()=>void;nextWord?:()=>void};
export type WritingEvent="failed"|"demonstrated"|"guided"|"memory"|StrokeError;

export function HanziLessonWriting({nav,glyph,structure,stage,colors,settings,onEvent,onAdvance,previous,next,info,controls,hints}:{
  nav:Navigation;glyph:string;structure?:Structure;stage:HanziLesson["stage"];colors:boolean;settings?:TestSettings;
  onEvent:(event:WritingEvent)=>void;onAdvance:()=>void;previous?:()=>void;next?:()=>void;
  controls?:ReactNode;
  hints?:ReactNode;
  info:(regions:readonly Region[],completed:boolean)=>ReactNode;
}) {
  const {data,error,retry}=useStrokeData(glyph);
  const [free]=useState(()=>pref("mode")==="free");
  const [lines,draw]=useState<Point[][]>(nav.snapshot?.lines??[]);
  const [checked,check]=useState(nav.snapshot?.checked??false);
  const [review,analyze]=useState(false);
  const {step,play}=useReplay();
  const [phase,setPhase]=useState<GlyphPhase>(()=>nav.snapshot?.phase??lessonWritingPhase(stage));
  const [accepted,setAccepted]=useState(nav.snapshot?.accepted??0);
  const [rejected,setRejected]=useState<Point[]>();
  const [busy,setBusy]=useState(false);
  const [replays,setReplays]=useState(0);
  const errors=useRef(nav.snapshot?.errors??0);
  const locked=useRef(false);
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const [replayFromMemory,setReplayFromMemory]=useState(false);
  const regions=data && lessonColors(colors,phase,replayFromMemory) ? resolveStructure(glyph,structure,data).areas : [];

  useEffect(()=>()=>clearTimeout(timer.current),[]);

  function go(action?:()=>void){
    if(!action||busy)return;
    nav.save({phase:phase==="demo"?afterDemonstration(replayFromMemory):phase,accepted,errors:errors.current,lines,checked});
    action();
  }
  function grade(correct:boolean){
    if(locked.current||!lines.length||phase==="complete")return;
    if(correct){nav.save({phase:"complete",accepted:0,errors:errors.current,lines,checked});setPhase("complete");onEvent("memory");pause(onAdvance,420)}
    else {errors.current++;onEvent("failed");draw([]);check(false)}
  }
  function pause(action:()=>void,delay:number) {
    locked.current=true;
    setBusy(true);
    timer.current=setTimeout(()=>{
      action();
      locked.current=false;
      setBusy(false);
    },delay);
  }
  function reset() {
    setAccepted(0);
    setRejected(undefined);
    errors.current=0;
  }
  function demonstrate() {
    if (!data || locked.current || (phase!=="guided" && phase!=="memory")) return;
    setReplayFromMemory(phase==="memory");
    setReplays(value=>value+1);
    reset();
    setPhase("demo");
  }
  function stroke(path:Point[]) {
    if (!data || locked.current || (phase!=="guided" && phase!=="memory")) return;
    const issue=checkStroke(path,data.medians,accepted);
    if (issue) {
      setRejected(path);
      onEvent(issue);
      const outcome=mistakeStep(errors.current,settings?.errorLimit ?? defaultTestSettings.errorLimit);
      errors.current=outcome.count;
      pause(()=>{if (outcome.reset) setAccepted(0);setRejected(undefined);},STROKE_ERROR_MS);
      return;
    }
    const count=accepted+1;
    setAccepted(count);
    if (count!==data.strokes.length) return;
    if (phase==="guided") {
      pause(()=>{reset();setPhase("memory");},420);
      onEvent("guided");
    } else {
      nav.save({phase:"complete",accepted:count,errors:errors.current,lines:[],checked:false});
      setPhase("complete");
      pause(onAdvance,420);
      onEvent("memory");
    }
  }
  return <>
    {info(regions,phase==="complete")}
    {hints}
    {data && free ? <>
      <StrokeBoard data={data} key={replays} phase={phase==="demo"?"demo":checked?"guided":"memory"} contour showCounter={false} regions={regions}
       onDone={()=>setPhase("guided")} onStroke={phase==="complete"||step!==undefined?undefined:path=>{check(false);draw(old=>[...old,path])}}>
        <Ink lines={lines} step={step}/>
      </StrokeBoard>
      {review&&<WritingReview auto lines={lines} areas={resolveStructure(glyph,structure,data).areas} data={data} retry={()=>{draw([]);check(false);analyze(false)}} accept={()=>analyze(false)}/>}
    </> : data ? <StrokeBoard key={replays} data={data} phase={phase==="complete" ? "memory" : phase} contour showCounter={false}
      accepted={phase==="complete"?data.strokes.length:accepted} rejected={rejected} regions={regions}
      onDone={()=>{
        const next=afterDemonstration(replayFromMemory);
        setReplayFromMemory(false);
        setPhase(next);
        if (next==="guided") onEvent("demonstrated");
      }} onStroke={busy ? undefined : stroke}/>
      : <div className="hanzi-loading" role="status">{error ? <button className="text-button" onClick={retry}>Повторить загрузку черт</button> : "Загружаем черты…"}</div>}
    <div className="hanzi-tools hanzi-writing-tools">
      <button className="icon" aria-label="Предыдущее слово" disabled={busy||!nav.prevWord} onClick={()=>go(nav.prevWord)}><ChevronsLeft size={19}/></button>
      <button type="button" className="icon" aria-label="Предыдущий иероглиф" title="Предыдущее" disabled={busy||!previous} onClick={()=>go(previous)}><ArrowLeft size={19}/></button>
      <button type="button" className="icon" aria-label="Показать образец" title="Показать образец" disabled={busy || !data || (phase!=="guided" && phase!=="memory")} onClick={demonstrate}><Eye size={19}/></button>
      <button type="button" className="icon" aria-label="Следующий иероглиф" title="Следующее" disabled={busy||!next} onClick={()=>go(next)}><ArrowRight size={19}/></button>
      <button className="icon" aria-label="Следующее слово" disabled={busy||!nav.nextWord} onClick={()=>go(nav.nextWord)}><ChevronsRight size={19}/></button>
    </div>
    {free&&<fieldset className="free-tools" disabled={!data||!lines.length||busy||phase==="demo"||phase==="complete"||step!==undefined}>
      <button aria-label="Ошибка" onClick={()=>grade(false)}><X/></button>
      <button aria-label="Автоанализ" onClick={()=>analyze(true)}><Search/></button>
      <button onClick={()=>{check(true);demonstrate()}}>Проверить</button>
      <button aria-label="Повторить моё написание" onClick={()=>play(lines.length)}><GraduationCap/></button>
      <button aria-label="Правильно" onClick={()=>grade(true)}><Check/></button>
    </fieldset>}
    {controls}
  </>;
}
