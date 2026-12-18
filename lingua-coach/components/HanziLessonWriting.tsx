"use client";

import {ArrowLeft,ArrowRight,Eye} from "lucide-react";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {checkStroke,type HanziLesson,type Point,type StrokeError} from "../lib/hanzi";
import {afterDemonstration,lessonColors,lessonWritingPhase,type GlyphPhase} from "../lib/hanzi-lesson-cycle";
import {defaultTestSettings,mistakeStep,STROKE_ERROR_MS,type TestSettings} from "../lib/hanzi-test";
import {resolveStructure,type Region,type Structure} from "../lib/hanzi-structure";
import {StrokeBoard,useStrokeData} from "./HanziBoard";

export type WritingEvent="demonstrated"|"guided"|"memory"|StrokeError;

export function HanziLessonWriting({glyph,structure,stage,colors,settings,onEvent,onAdvance,previous,next,info,controls,hints}:{
  glyph:string;structure?:Structure;stage:HanziLesson["stage"];colors:boolean;settings?:TestSettings;
  onEvent:(event:WritingEvent)=>void;onAdvance:()=>void;previous?:()=>void;next?:()=>void;
  controls?:ReactNode;
  hints?:ReactNode;
  info:(regions:readonly Region[],completed:boolean)=>ReactNode;
}) {
  const {data,error,retry}=useStrokeData(glyph);
  const [phase,setPhase]=useState<GlyphPhase>(()=>lessonWritingPhase(stage));
  const [accepted,setAccepted]=useState(0);
  const [rejected,setRejected]=useState<Point[]>();
  const [busy,setBusy]=useState(false);
  const [replays,setReplays]=useState(0);
  const errors=useRef(0);
  const locked=useRef(false);
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const [replayFromMemory,setReplayFromMemory]=useState(false);
  const regions=data && lessonColors(colors,phase,replayFromMemory) ? resolveStructure(glyph,structure,data).areas : [];

  useEffect(()=>()=>clearTimeout(timer.current),[]);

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
      setPhase("complete");
      pause(onAdvance,420);
      onEvent("memory");
    }
  }
  return <>
    {info(regions,phase==="complete")}
    {hints}
    {data ? <StrokeBoard key={replays} data={data} phase={phase==="complete" ? "memory" : phase} contour showCounter={false}
      accepted={accepted} rejected={rejected} regions={regions}
      onDone={()=>{
        const next=afterDemonstration(replayFromMemory);
        setReplayFromMemory(false);
        setPhase(next);
        if (next==="guided") onEvent("demonstrated");
      }} onStroke={busy ? undefined : stroke}/>
      : <div className="hanzi-loading" role="status">{error ? <button className="text-button" onClick={retry}>Повторить загрузку черт</button> : "Загружаем черты…"}</div>}
    <div className="hanzi-tools hanzi-writing-tools">
      <button type="button" className="icon" aria-label="Предыдущее" title="Предыдущее" disabled={!previous} onClick={previous}><ArrowLeft size={19}/></button>
      <button type="button" className="icon" aria-label="Показать образец" title="Показать образец" disabled={busy || !data || (phase!=="guided" && phase!=="memory")} onClick={demonstrate}><Eye size={19}/></button>
      <button type="button" className="icon" aria-label="Следующее" title="Следующее" disabled={!next} onClick={next}><ArrowRight size={19}/></button>
    </div>
    {controls}
  </>;
}
