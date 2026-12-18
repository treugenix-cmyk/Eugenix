"use client";
import {useEffect,useId,useRef,useState,type PointerEvent} from "react";
import {sample,type Point,type StrokeData} from "../lib/hanzi";
import type { Region } from "../lib/hanzi-structure";
import {loadCharacter} from "../lib/hanzi-data";

export {loadCharacter};
const size=1024;
const duration=650;

export function useStrokeData(char:string) {
  const [result,setResult]=useState<StrokeData|null>(null);
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let alive=true;
    void loadCharacter(char).then(data=>{if (alive) setResult(data);},()=>{if (alive) setError(true);});
    return ()=>{alive=false;};
  },[char,retry]);
  return {data:result,error,retry:()=>{setError(false);setRetry(i=>i+1);}};
}

const screenPoint=([x,y]:Point)=>[x,900-y] as Point;
const strokePoints=(points:Point[])=>points.map(point=>screenPoint(point).join(",")).join(" ");

export function StrokeBoard({children,data,phase,accepted=0,rejected,onStroke,onDone,label,regions=[],contour=false,showCounter=true}:{
  children?:React.ReactNode;label?:string;contour?:boolean;showCounter?:boolean;regions?: Region[];data:StrokeData;phase:"study"|"demo"|"guided"|"memory";accepted?:number;rejected?:Point[];
  onStroke?:(path:Point[])=>void;onDone?:()=>void;
}) {
  const maskId=useId();
  const [elapsed,setElapsed]=useState(0);
  const [ink,setInk]=useState<Point[]>([]);
  const live=useRef<{id:number;points:Point[]}|null>(null);
  const done=useRef(onDone);
  useEffect(()=>{done.current=onDone;},[onDone]);
  useEffect(()=>{
    if (phase!=="demo") return;
    let frame:number;
    let start:number|undefined;
    function step(now:number) {
      start ??= now;
      const time=now-start;
      setElapsed(time);
      if (time<duration*data.strokes.length+220) frame=requestAnimationFrame(step);
      else done.current?.();
    }
    frame=requestAnimationFrame(step);
    return ()=>cancelAnimationFrame(frame);
  },[phase,data]);
  const index=Math.min(data.strokes.length,Math.floor(elapsed/duration));
  const model=data.medians[index];
  const pointIndex=Math.floor((elapsed%duration)/duration*79);
  const trail=phase==="demo" && model ? sample(model,80).slice(0,pointIndex+1) : [];
  const dot=trail.length ? screenPoint(trail.at(-1)!) : undefined;
  const writing=phase==="guided" || phase==="memory";
  function collect(event:PointerEvent<SVGSVGElement>) {
    const bounds=event.currentTarget.getBoundingClientRect();
    return (event.nativeEvent.getCoalescedEvents?.() || []).concat(event.nativeEvent).map(({clientX,clientY})=>[
      Math.max(0,Math.min(size,(clientX-bounds.left)/bounds.width*size)),
      900-Math.max(0,Math.min(size,(clientY-bounds.top)/bounds.height*size)),
    ] as Point);
  }
  function stop(event:PointerEvent<SVGSVGElement>,accept:boolean) {
    const stroke=live.current;
    if (stroke?.id!==event.pointerId) return;
    live.current=null;
    setInk([]);
    if (accept) onStroke?.([...stroke.points,...collect(event)]);
  }
  return <div className="hanzi-board-wrap">
    <svg className="hanzi-board" data-phase={phase} data-writing={writing && !!onStroke} viewBox="0 0 1024 1024" role="img"
      aria-label={label ?? (writing ? "Поле для письма" : "Образец написания")}
      onPointerDown={event=>{
        if (!writing || !onStroke || live.current || event.button!==0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        const points=collect(event);
        live.current={id:event.pointerId,points};
        setInk(points);
      }} onPointerMove={event=>{
        if (live.current?.id!==event.pointerId) return;
        live.current.points.push(...collect(event));
        setInk([...live.current.points]);
      }} onPointerUp={event=>stop(event,true)} onPointerCancel={event=>stop(event,false)} onLostPointerCapture={event=>stop(event,false)}>
      <path className="hanzi-grid" d="M512 0V1024 M0 512H1024 M0 0L1024 1024 M1024 0L0 1024"/>
      {regions.map(region=><rect key={region.id} x={region.x*1024} y={region.y*1024} width={region.width*1024} height={region.height*1024} rx={16} fill={region.color} fillOpacity={.22} stroke={region.color} strokeOpacity={.85} strokeWidth={1} vectorEffect="non-scaling-stroke"/>)}
      <g transform="translate(0 900) scale(1 -1)">
        {data.strokes.map((path,i)=>{
          if (phase==="memory" && i>=accepted) return null;
          const style=i<accepted ? "hanzi-accepted" : (phase==="study" && !contour) || (phase==="demo" && i<index) ? "hanzi-filled" : "hanzi-outline";
          return <path key={i} d={path} className={style}/>;
        })}
      </g>
      {phase==="demo" && model && <g>
        <defs><mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={size} height={size}>
          <polyline points={strokePoints(trail)} fill="none" stroke="white" strokeWidth="210" strokeLinecap="round" strokeLinejoin="round"/>
        </mask></defs>
        <g mask={`url(#${maskId})`}><path transform="translate(0 900) scale(1 -1)" d={data.strokes[index]} className="hanzi-current"/></g>
        {dot && <circle className="hanzi-current" cx={dot[0]} cy={dot[1]} r="21"/>}
      </g>}
      {children}
      {writing && ink.length>1 && <polyline points={strokePoints(ink)} className="hanzi-ink"/>}
      {writing && rejected && <polyline points={strokePoints(rejected)} className="hanzi-ink wrong"/>}
    </svg>
    {phase==="demo" && showCounter && <span className="hanzi-stroke-number">Черта {Math.min(index+1,data.strokes.length)} / {data.strokes.length}</span>}
  </div>;
}
