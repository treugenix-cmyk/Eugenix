"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

const OpenSelect = createContext<{id:string|null; setId:(id:string|null)=>void}>({id:null,setId:()=>{}});

export function SettingsSelectGroup({children}:{children:ReactNode}) {
  const [id,setId]=useState<string|null>(null);
  return <OpenSelect.Provider value={{id,setId}}>{children}</OpenSelect.Provider>;
}

type Option<T> = {value:T;label:string;disabled?:boolean};

export function SettingsSelect<T extends string|number>({label,hideLabel=false,value,options,onChange}:{
  label:string;hideLabel?:boolean;value:T;options:readonly Option<T>[];onChange:(value:T)=>void;
}) {
  const id=useId();
  const group=useContext(OpenSelect);
  const open=group.id===id;
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const list=useRef<HTMLDivElement>(null);
  const [active,setActive]=useState(0);
  const [placement,setPlacement]=useState({above:false,height:240});
  const selected=options.findIndex(option=>option.value===value);
  const enabled=options.flatMap((option,index)=>option.disabled ? [] : [index]);

  function close(restore=false) {
    group.setId(null);
    if (restore) trigger.current?.focus();
  }

  function choose(index:number) {
    const option=options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    close(true);
  }

  function show() {
    setActive(enabled.includes(selected) ? selected : (enabled[0] ?? 0));
    group.setId(id);
  }

  useLayoutEffect(()=>{
    if (!open) return;
    const update=()=>{
      const rect=trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const viewport=window.visualViewport;
      const top=viewport?.offsetTop ?? 0;
      const below=top+(viewport?.height ?? window.innerHeight)-rect.bottom-8;
      const above=rect.top-top-8;
      const flip=below<Math.min(240,options.length*36+8) && above>below;
      setPlacement({above:flip,height:Math.max(0,Math.min(240,flip ? above : below))});
    };
    update();
    list.current?.focus({preventScroll:true});
    window.addEventListener("resize",update);
    window.addEventListener("scroll",update,true);
    window.visualViewport?.addEventListener("resize",update);
    window.visualViewport?.addEventListener("scroll",update);
    return ()=>{
      window.removeEventListener("resize",update);
      window.removeEventListener("scroll",update,true);
      window.visualViewport?.removeEventListener("resize",update);
      window.visualViewport?.removeEventListener("scroll",update);
    };
  },[open,options.length]);

  useLayoutEffect(()=>{
    if (!open || !list.current) return;
    const menu=list.current;
    const option=menu.children[active] as HTMLElement|undefined;
    if (!option) return;
    if (option.offsetTop<menu.scrollTop) menu.scrollTop=option.offsetTop;
    else if (option.offsetTop+option.offsetHeight>menu.scrollTop+menu.clientHeight) {
      menu.scrollTop=option.offsetTop+option.offsetHeight-menu.clientHeight;
    }
  },[open,active,placement.height]);

  const setOpenId=group.setId;
  useEffect(()=>{
    if (!open) return;
    const dismiss=(event:PointerEvent|FocusEvent)=>{
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpenId(null);
    };
    document.addEventListener("pointerdown",dismiss);
    document.addEventListener("focusin",dismiss);
    return ()=>{
      document.removeEventListener("pointerdown",dismiss);
      document.removeEventListener("focusin",dismiss);
    };
  },[open,setOpenId]);

  function onListKey(event:KeyboardEvent) {
    const position=enabled.indexOf(active);
    switch(event.key) {
      case "ArrowDown": setActive(enabled[Math.min(enabled.length-1,position+1)] ?? active); break;
      case "ArrowUp": setActive(enabled[Math.max(0,position-1)] ?? active); break;
      case "Home": setActive(enabled[0] ?? active); break;
      case "End": setActive(enabled.at(-1) ?? active); break;
      case "Enter":
      case " ": choose(active); break;
      case "Escape": close(true); break;
      case "Tab": trigger.current?.focus(); close(); return;
      default: return;
    }
    event.preventDefault();
  }

  return <div className="field settings-select" ref={root}>
    <span id={id+"-label"} className={hideLabel ? "sr-only" : undefined}>{label}</span>
    <div className="settings-select-control">
    <button ref={trigger} type="button" className="settings-select-trigger"
      aria-labelledby={id+"-label "+id+"-value"} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id+"-list" : undefined}
      onClick={()=>open ? close(true) : show()}
      onKeyDown={event=>{
        if (event.key==="ArrowDown" || event.key==="ArrowUp") {event.preventDefault();show();}
        if (event.key==="Escape" && open) {event.preventDefault();close(true);}
      }}>
      <span id={id+"-value"}>{options[selected]?.label ?? value}</span><ChevronDown size={16} aria-hidden="true"/>
    </button>
    {open && <div ref={list} id={id+"-list"} className="settings-select-list" data-above={placement.above}
      style={{maxHeight:placement.height}} tabIndex={-1} role="listbox" aria-labelledby={id+"-label"}
      aria-activedescendant={id+"-"+active} onKeyDown={onListKey}>
      {options.map((option,index)=><div key={option.value} id={id+"-"+index} role="option"
        aria-selected={index===selected} aria-disabled={option.disabled || undefined}
        data-active={index===active} onMouseMove={()=>{if (!option.disabled) setActive(index);}}
        onClick={()=>choose(index)}>{option.label}</div>)}
    </div>}
    </div>
  </div>;
}
