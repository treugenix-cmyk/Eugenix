"use client";

import {useState} from "react";
import {Download} from "lucide-react";
import {serializeUserBackup} from "../lib/user-backup";
import type {Store} from "../lib/session";
import {useVoice} from "./VoiceControls";

export function downloadUserBackup(json:string,kind:"backup"|"sync-conflicts"="backup") {
  const url=URL.createObjectURL(new Blob([json],{type:"application/json"}));
  const link=document.createElement("a");
  link.href=url;
  link.download=`lingua-coach-${kind}-${new Date().toISOString().slice(0,10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function UserBackupSettings({store}:{store:Store}) {
  const {settings,history}=useVoice();
  const [error,setError]=useState("");
  function download() {
    try {
      downloadUserBackup(serializeUserBackup(store,settings,history));
      setError("");
    } catch {
      setError("Не удалось подготовить резервную копию.");
    }
  }
  return <section className="surface hanzi-settings">
    <h2>Резервная копия</h2>
    <button type="button" className="button" onClick={download}><Download size={17}/> Скачать данные (JSON)</button>
    {error && <p role="alert">{error}</p>}
  </section>;
}
