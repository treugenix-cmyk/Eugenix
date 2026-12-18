"use client";
import {Annotated} from "./Gloss";
import {WritingReview} from "./WritingReview";
import {useAutoWord} from "./Practice";
import {shuffled} from "../lib/session";
import {ExerciseSummary} from "./ExerciseSummary";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {ArrowLeft,ArrowRight,Eye,EyeOff,Lightbulb,Play,SkipForward} from "lucide-react";
import {checkStroke,type Point,type StrokeData,type StrokeError,type HanziLesson} from "../lib/hanzi";
import {availableHints,defaultTestSettings,hintLabels,mistakeStep,recordTestResult,toggleTestAnswer,STROKE_ERROR_MS,type Hint,type TestItem,type TestResult,type TestSettings} from "../lib/hanzi-test";
import {HanziColorHints} from "./HanziColorHints";
import {loadCharacter,StrokeBoard} from "./HanziBoard";

import {resolveStructure,type Component,type Structure} from "../lib/hanzi-structure";
import {SpeechButtons,useVoice} from "./VoiceControls";

type GuidedOptions={
  previous?:()=>void;next?:()=>void;onAdvance?:()=>void;initialStage?:HanziLesson["stage"];
  onPracticeEvent?:(event:StrokeError|"guided")=>void;prompt?:ReactNode;footer?:ReactNode;mnemonic?:(parts:Component[])=>ReactNode;
};
export function HanziTest({items,settings=defaultTestSettings,onResult,guided=false,visible=true,structures,randomOrder=false,...options}:GuidedOptions & {
  randomOrder?:boolean;items:TestItem[];settings?:TestSettings;onResult:(result:TestResult)=>void;guided?:boolean;visible?:boolean;structures:Record<string,Structure>;
}) {
  const [started,setStarted]=useState(Date.now);
  const [showSummary,setShowSummary]=useState(true);
  const [repeatOrder,setRepeatOrder]=useState<string[]>();
  const queue=repeatOrder ? [...items].sort((a,b)=>repeatOrder.indexOf(a.id)-repeatOrder.indexOf(b.id)) : items;
  const [completed,setCompleted]=useState<string[]>([]);
  const [results,setResults]=useState<TestResult[]>([]);
  const [selected,setSelected]=useState<string>();
  const [retained,setRetained]=useState<TestItem>();
  const chosen=queue.find(item=>item.id===selected && !completed.includes(item.id))
    ?? (retained && !completed.includes(retained.id) ? retained : undefined)
    ?? queue.find(item=>!completed.includes(item.id));
  const [current,setCurrent]=useState<string>();
  if (chosen && current!==chosen.id) {
    setCurrent(chosen.id);
    setRetained(chosen);
    setSelected(chosen.id);
  }
  if (!items.length && !chosen && !results.length) return <p>В выбранных наборах нет заданий.</p>;
  function restart() {
    if(randomOrder) setRepeatOrder(shuffled(items.map(item=>item.id)));setCompleted([]);setResults([]);setSelected(undefined);setCurrent(undefined);
    setStarted(Date.now());setShowSummary(true);
  }
  if (!chosen) {
    const passed=results.filter(item=>item.result==="passed").length;
    const correct=results.filter(item=>item.result==="passed" && item.errors===0).length;
    return !guided && visible && showSummary && results.length ? <ExerciseSummary started={started}
      done={passed} total={new Set([...completed,...items.map(item=>item.id)]).size}
      percent={Math.round(100*correct/results.length)} onRepeat={restart} onFinish={()=>setShowSummary(false)}/>
      : <button type="button" className="button" onClick={restart}>Повторить {guided ? "письмо" : "тест"}</button>;
  }
  return <>
    <TestQuestion key={chosen.id+chosen.text} item={chosen} settings={settings} guided={guided} visible={visible} structures={structures}
      {...options} onResult={result=>{if (!guided) setResults(previous=>[...previous,result]);onResult(result);}} onNext={()=>{setCompleted(value=>[...value,chosen.id]);options.onAdvance?.();}}/>
  </>;
}

function TestQuestion({item,settings,guided,visible,onResult,onNext,structures,initialStage,previous,next,onPracticeEvent,prompt,footer,mnemonic}:GuidedOptions & {
  item:TestItem;settings:TestSettings;guided:boolean;visible:boolean;onResult:(result:TestResult)=>void;onNext:()=>void;structures:Record<string,Structure>;
}) {
  const {service}=useVoice();
  const announce=useRef(guided && (!initialStage || initialStage==="study"));
  const speechId=`hanzi-word-${item.id}`;
  useEffect(()=>{
    if (!visible || !announce.current) return;
    announce.current=false;
    void service.speakText(speechId,item.text,"zh");
  },[visible,service,speechId,item.text]);
  useAutoWord("test",item.text,"zh",visible);
  const glyphs=[...item.text];
  const [data,setData]=useState<StrokeData[]>();
  const [loadFailed,setLoadFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const [current,setCurrent]=useState(0);
  const [filled,setFilled]=useState(0);
  const [accepted,setAccepted]=useState(0);
  const [rejected,setRejected]=useState<Point[]>();
  const [active,setActive]=useState<Hint[]>([]);
  const [reveal,setReveal]=useState(false);
  const answer=useRef({open:false,views:0});
  const usedHints=useRef<Hint[]>([]);
  const [demonstration,setDemonstration]=useState<"animating"|"holding"|null>(null);
  const playing=useRef(false);
  const playTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const strokeOrderViews=useRef<NonNullable<TestResult["strokeOrderViews"]>>([]);
  const [trainingPhase,setTrainingPhase]=useState<"study"|"demo"|"guided"|"memory">(guided ? initialStage ?? "study" : "memory");
  const resume=useRef<"guided"|"memory">("guided");
  const [busy,setBusy]=useState(false);
  const [boardKey,setBoardKey]=useState(0);
  const [order]=useState(()=>[...settings.order]);
  const [limit]=useState(settings.errorLimit);
  const [colorScope]=useState(settings.colorScope ?? "all");
  const [colorContent]=useState(settings.colorContent ?? "both");
  const incomplete=useRef(new Set<number>());
  const glyphErrors=useRef<number[]>([]);
  const failures=useRef(0), errors=useRef(0), resets=useRef(0), locked=useRef(false);
  const finished=useRef(false);
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const pending=useRef<(()=>void)|undefined>(undefined);
  useEffect(()=>{
    if (visible) return ()=>clearTimeout(playTimer.current);
    if (!playing.current) return;
    playing.current=false;
    queueMicrotask(()=>setDemonstration(null));
  },[visible]);
  useEffect(()=>()=>{
    clearTimeout(timer.current);
    pending.current=undefined;
  },[]);
  useEffect(()=>{
    if (visible || !pending.current) return;
    clearTimeout(timer.current);
    const finish=pending.current;
    // Finish the visual transition after leaving the screen, without retaining a running timer.
    queueMicrotask(()=>{if (pending.current===finish) finish();});
  },[visible]);
  useEffect(()=>{
    let alive=true;
    void Promise.all([...item.text].map(loadCharacter)).then(result=>{if (alive) setData(result);},()=>{if (alive) setLoadFailed(true);});
    return ()=>{alive=false;};
  },[item.text,retry]);
  function pause(ms:number,done:()=>void) {
    locked.current=true;setBusy(true);
    pending.current=()=>{pending.current=undefined;locked.current=false;setBusy(false);done();};
    timer.current=setTimeout(()=>pending.current?.(),ms);
  }
  const [lines,draw]=useState<Point[][]>([]);
  const [review,analyze]=useState(false);
  function erase() {
    draw([]);analyze(false);
    setAccepted(0);setRejected(undefined);failures.current=0;setBoardKey(key=>key+1);
  }
  function finish(result:TestResult["result"]) {
    if (finished.current) return;
    finished.current=true;
    playing.current=false;
    clearTimeout(playTimer.current);
    onResult({...recordTestResult(item.sourceId ?? item.id,result,errors.current,resets.current,usedHints.current,answer.current.views,strokeOrderViews.current),
      glyphResults:glyphs.map((glyph,index)=>({glyph,passed:!incomplete.current.has(index)&&(result==="passed" || index<filled),errors:glyphErrors.current[index] ?? 0}))});
    if (result==="skipped") {
      service.stopSpeech();
      clearTimeout(timer.current);
      pending.current=undefined;
      onNext();
    } else pause(850,()=>{service.stopSpeech();onNext();});
  }
  function stroke(points:Point[]) {
    if (!visible || finished.current || locked.current || playing.current || answer.current.open || !data) return;
    const expected=data[current];
    if(!guided)draw(old=>[...old,points]);
    const issue=checkStroke(points,expected.medians,accepted);
    if (issue) {
      onPracticeEvent?.(issue);
      const outcome=mistakeStep(failures.current,limit);
      failures.current=outcome.count;errors.current++;
      glyphErrors.current[current]=(glyphErrors.current[current] ?? 0)+1;
      if (outcome.reset) resets.current++;
      setRejected(points);
      pause(STROKE_ERROR_MS,()=>{if (outcome.reset) erase();else setRejected(undefined);});
      return;
    }
    const count=accepted+1;
    setAccepted(count);
    if (count!==expected.strokes.length) return;
    if(!guided)return;
    setFilled(current+1);
    if (trainingPhase==="guided") {
      if (current+1===glyphs.length) onPracticeEvent?.("guided");
      pause(420,()=>{
        erase();
        if (current+1===glyphs.length) {
          setCurrent(0);setFilled(0);setTrainingPhase("memory");
        } else {
          setCurrent(value=>value+1);setTrainingPhase("demo");
        }
      });
      return;
    }
    advance();
  }
  function advance(){
    setFilled(current+1);
    if (current+1===glyphs.length) {
      finish(incomplete.current.size?"skipped":"passed");
    } else pause(420,()=>{erase();setCurrent(value=>value+1);});
  }
  const structural=data ? glyphs.map((char,index)=>resolveStructure(char,structures[char],data[index])) : [];
  const hasAnimation=!!data?.[current]?.strokes.length && data[current].strokes.length===data[current].medians.length;
  const offered=availableHints(order,item,structural.some(entry=>entry.areas.length>0),hasAnimation);
  const nextHint=offered.find(hint=>!active.includes(hint));
  function hint() {
    if (!visible || locked.current || finished.current) return;
    const next=offered.find(hint=>!usedHints.current.includes(hint));
    if (!next) return;
    usedHints.current=[...usedHints.current,next];
    setActive(usedHints.current);
  }
  function toggleAnswer() {
    if (!visible || !data || locked.current || playing.current || finished.current) return;
    answer.current=toggleTestAnswer(answer.current);
    setReveal(answer.current.open);
  }
  function playStrokeOrder() {
    if (!visible || !hasAnimation || !usedHints.current.includes("strokeOrder") || answer.current.open ||
      locked.current || playing.current || finished.current) return;
    playing.current=true;
    const views=strokeOrderViews.current;
    const recorded=views.find(entry=>entry.index===current);
    strokeOrderViews.current=recorded
      ? views.map(entry=>entry.index===current ? {...entry,views:entry.views+1} : entry)
      : [...views,{index:current,glyph:glyphs[current],views:1}];
    setAccepted(0);
    setRejected(undefined);
    setBoardKey(key=>key+1);
    setDemonstration("animating");
  }
  function finishDemonstration() {
    if (!visible || !playing.current || finished.current) return;
    setDemonstration("holding");
    playTimer.current=setTimeout(()=>{
      playing.current=false;
      setDemonstration(null);
    },1000);
  }
  const regions=(guided ? trainingPhase!=="memory" : active.includes("color"))
    ? structural.map(entry=>entry.areas) : [];
  const hiddenAnswer=(text:string)=>glyphs.reduce((value,char)=>value.replaceAll(char,"□"),text);
  const phonetic=!guided && active.includes("pinyin");
  return <div className="hanzi-lesson">
    {prompt ?? <div className="hanzi-test-prompt">
      {phonetic && <SpeechButtons id={speechId} text={item.text} language="zh" label="Произнести слово" compact/>}
      <div><strong className="hanzi-test-meaning">{hiddenAnswer(item.meaning)}</strong>
        {phonetic && <> <span className="hanzi-test-pinyin" lang="zh-Latn">{item.pinyin}</span></>}
      </div>
    </div>}
    {guided && trainingPhase==="study" && <strong className="hanzi-card-character" lang="zh-Hans">{item.text}</strong>}
    <div className="hanzi-slots" aria-label={`Написано ${filled} из ${glyphs.length}`}>
      {glyphs.map((char,index)=><span key={index} lang="zh-Hans" data-active={index===filled} data-filled={index<filled}>{index<filled ? char : "—"}</span>)}
    </div>
    {guided && <div>{item.pinyin || "Пиньинь не добавлен."}</div>}
    {active.includes("association") && (item.association ? <div className="hanzi-test-association"><Annotated text={item.association}/></div> : <small>Ассоциация пока не сохранена.</small>)}
    <HanziColorHints groups={!guided && colorScope==="current" ? [regions[current] ?? []] : regions}
      meaningOnly={!guided && colorContent==="meaning"}/>
    {mnemonic?.(structural.flatMap(({parts})=>parts.filter(part=>!glyphs.includes(part.symbol))))}
    {data ? <div className="hanzi-test-board">
      {visible && (demonstration ? <StrokeBoard key="stroke-order" data={data[current]}
        phase={demonstration==="animating" ? "demo" : "study"} label="Порядок написания" regions={regions[current]} onDone={finishDemonstration}/>
        : reveal ? <StrokeBoard key="answer" data={data[current]} phase="study" label="Ответ" regions={regions[current]}/> : <StrokeBoard key={boardKey} data={data[current]} phase={trainingPhase}
        accepted={accepted} rejected={rejected} regions={regions[current]} onStroke={busy||accepted===data[current].strokes.length ? undefined : stroke}
        onDone={()=>{setTrainingPhase(resume.current);resume.current="guided";}}/>)}
    </div> : <div className="hanzi-loading" role="status">{loadFailed ? <button type="button" className="text-button" onClick={()=>{setLoadFailed(false);setRetry(value=>value+1);}}>Повторить загрузку черт</button> : "Загружаем черты…"}</div>}
    {!guided&&data&&visible&&<>
      <button className="button primary" disabled={!lines.length||busy||!!demonstration||reveal} onClick={()=>analyze(true)}>Проверить</button>
      {review&&<WritingReview lines={lines} areas={structural[current].areas} data={data[current]} retry={erase} close={()=>analyze(false)} accept={()=>{
        analyze(false);
        if(accepted!==data[current].strokes.length){
          errors.current++;
          glyphErrors.current[current]=(glyphErrors.current[current]??0)+1;
          incomplete.current.add(current);
        }
        advance();
      }}/>}
    </>}
    {guided && trainingPhase==="study" ? <div className="hanzi-study-nav">
      <button type="button" className="button" disabled={!previous} onClick={previous}>Предыдущее</button>
      <button type="button" className="button primary" disabled={!data} onClick={()=>setTrainingPhase("demo")}>Обучение</button>
      <button type="button" className="button" disabled={!next} onClick={next}>Следующее</button>
    </div> : guided ? <div className="hanzi-tools hanzi-writing-tools">
        <button type="button" className="icon" aria-label="Предыдущее" disabled={!previous} onClick={previous}><ArrowLeft size={19}/></button>
        <button type="button" className="icon" aria-label="Показать образец" disabled={busy || !data || trainingPhase==="demo"} onClick={()=>{
          resume.current=trainingPhase==="memory" ? "memory" : "guided";
          erase();setTrainingPhase("demo");
        }}><Eye size={19}/></button>
        <button type="button" className="icon" aria-label="Следующее" disabled={!next} onClick={next}><ArrowRight size={19}/></button>
        <SpeechButtons id={speechId} text={item.text} language="zh" label="Произнести иероглиф" compact stopOnRepeat/>
    </div> : <>
      <div className="hanzi-test-tools">
        <button type="button" className="hanzi-test-action" aria-label="Пропустить слово" title="Пропустить слово"
          disabled={filled===glyphs.length} onClick={()=>finish("skipped")}><SkipForward size={22}/></button>
        <button type="button" className="hanzi-test-action" aria-label={reveal ? "Скрыть ответ" : "Показать ответ"} aria-pressed={reveal}
          disabled={busy || !!demonstration || !data || filled===glyphs.length} onClick={toggleAnswer}>{reveal ? <EyeOff size={22}/> : <Eye size={22}/>}</button>
        <div className="hanzi-test-hint-actions">
          {active.includes("strokeOrder") && <button type="button" className="hanzi-test-action" aria-label="Показать порядок написания"
            title="Показать порядок написания" disabled={busy || reveal || !!demonstration || !hasAnimation} onClick={playStrokeOrder}><Play size={22}/></button>}
          {!!offered.length && <button type="button" className="hanzi-test-action" aria-label="Подсказка" disabled={busy || !data || !nextHint} onClick={hint}
            title={nextHint ? hintLabels[nextHint] : undefined}><Lightbulb size={22}/></button>}
        </div>
      </div>
    </>}
    {footer}
  </div>;
}
