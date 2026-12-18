"use client";
import {useEffect,useRef,useState} from "react";
import {Check,Clock3,Play,Square} from "lucide-react";

export function ExerciseSummary({started,elapsedMs,done,total,percent,onRepeat,onFinish}:{started:number;elapsedMs?:number;done:number;total:number;percent?:number;onRepeat:()=>void;onFinish:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [elapsed]=useState(()=>Math.max(0,Math.floor((elapsedMs ?? Date.now()-started)/1000)));
  useEffect(()=>{dialog.current?.showModal();},[]);
  const time=`${String(Math.floor(elapsed/60)).padStart(2,"0")}:${String(elapsed%60).padStart(2,"0")}`;
  return <dialog ref={dialog} className="modal exercise-summary" aria-label="Упражнение завершено!" onCancel={event=>event.preventDefault()}>
    <div className="exercise-check"><Check size={30}/></div>
    <h2>Упражнение завершено!</h2><p>Результаты тренировки</p>
    <div className="exercise-summary-stats">
      <div><strong>{done}/{total}</strong><span>Пройдено слов</span></div>
      <div><strong>{percent===undefined ? "—" : percent+"%"}</strong><span>Правильных ответов</span></div>
    </div>
    <p className="exercise-time"><Clock3 size={17}/> Время: {time}</p>
    <div className="exercise-summary-actions">
      <button className="button exercise-primary" type="button" onClick={onRepeat}><Play size={16} fill="currentColor"/>Повторить</button>
      <button className="button exercise-secondary" type="button" onClick={onFinish}><Square size={15} fill="currentColor"/>Завершить</button>
    </div>
  </dialog>;
}
