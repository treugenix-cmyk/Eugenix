"use client";

import {useEffect,useRef,useState} from "react";
import {lexicalInput,lexicalKey,lexicalOf,type EnglishDialect} from "../lib/english-lexical";
import type {EnglishLexicalSuggestion,Word} from "../lib/schema";
import {useVoice} from "./VoiceControls";

export function useEnglishLexical(words:Word[],dialect:EnglishDialect,
  onSave:(id:string,key:string,value:EnglishLexicalSuggestion,dialect:EnglishDialect)=>boolean) {
  const {service}=useVoice();
  const jobs=useRef(new Map<string,{key:string;controller:AbortController}>());
  const [failures,setFailures]=useState<Record<string,string>>({});
  const [revision,advance]=useState(0);

  useEffect(()=>{
    const pending=jobs.current;
    return ()=>{for (const job of pending.values()) job.controller.abort();};
  },[]);

  useEffect(()=>{
    const pending=jobs.current;
    const wanted=new Map(words.filter(word=>word.language==="English" && !lexicalOf(word,dialect))
      .map(word=>[word.id,{word,key:lexicalKey(word,dialect)}]));
    for (const [id,job] of pending) if (wanted.get(id)?.key!==job.key) job.controller.abort();
    for (const {word,key} of wanted.values()) {
      if (pending.size>=2) break;
      if (pending.has(word.id) || failures[word.id]===key) continue;
      const controller=new AbortController();
      pending.set(word.id,{key,controller});
      void service.suggestEnglishLexical(lexicalInput(word,dialect),controller.signal).then(value=>{
        if (!controller.signal.aborted && !onSave(word.id,key,value,dialect)) {
          setFailures(current=>({...current,[word.id]:key}));
        }
      }).catch(()=>{
        if (!controller.signal.aborted) setFailures(current=>({...current,[word.id]:key}));
      }).finally(()=>{
        pending.delete(word.id);
        if (!controller.signal.aborted || pending.size===0) advance(value=>value+1);
      });
    }
  },[dialect,failures,onSave,revision,service,words]);

  return {
    failed:(word:Word)=>failures[word.id]===lexicalKey(word,dialect),
    retry:(id:string)=>setFailures(current=>{
      const next={...current};
      delete next[id];
      return next;
    }),
  };
}
