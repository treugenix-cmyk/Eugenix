"use client";

import {useEffect,useRef,useState} from "react";
import {Check,Cloud,CloudAlert,CloudOff,CloudUpload,Download,RefreshCw,Upload,X} from "lucide-react";
import {downloadUserBackup} from "./UserBackupSettings";
import {serializeUserBackup} from "../lib/user-backup";
import {mergeUserBackup,parseUserBackup} from "../lib/restore-backup";
import {pendingSyncBackup,type SyncStatus} from "../lib/sync-client";
import type {UserData} from "../lib/sync-state";

function CheckedCloud({size,className,"data-state":state}:{size:number;className:string;"data-state":string}) {
  return <span className={className} data-state={state} aria-hidden="true"><Cloud size={size}/><Check size={11}/></span>;
}
const states={
  ready:{Icon:CheckedCloud,label:"Данные синхронизированы"},
  pending:{Icon:CloudUpload,label:"Ожидают синхронизации"},
  syncing:{Icon:CloudUpload,label:"Выполняется синхронизация"},
  offline:{Icon:CloudOff,label:"Нет интернет-соединения"},
  error:{Icon:CloudAlert,label:"Ошибка синхронизации"},
  "sign-in":{Icon:CloudAlert,label:"Требуется вход"},
} as const;

export function SyncIcon({status}:{status:SyncStatus}) {
  const {Icon}=states[status.state];
  return <Icon className="sync-icon" data-state={status.state} size={21} aria-hidden="true"/>;
}

function totals({store}:UserData) {
  return [store.vocabulary.filter(word=>word.language==="English").length,
    store.hanziNotebook?.cards.length ?? 0,store.cardSets?.sets.length ?? 0];
}

export function SyncDialog({status,automatic,onAutomatic,onSync,onClose,data,onRestore}:{
  status:SyncStatus;automatic:boolean;onAutomatic:(value:boolean)=>void;onSync:()=>void;onClose:()=>void;data:UserData;
  onRestore:(value:UserData)=>boolean;
}) {
  const modal=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const [preview,setPreview]=useState<UserData>();
  const [error,setError]=useState("");
  const selectedFile=useRef(0);
  useEffect(()=>{modal.current?.showModal();},[]);
  const counts=[...totals(data),status.pending];
  const proposed=preview && mergeUserBackup(data,preview);
  async function download() {
    try {
      downloadUserBackup(serializeUserBackup(data.store,data.voice.settings,data.voice.history,undefined,await pendingSyncBackup()));
      setError("");
    } catch {setError("Не удалось скачать резервную копию.");}
  }
  async function read(file:File) {
    const selected=++selectedFile.current;
    setError("");setPreview(undefined);
    try {
      if (file.size>25*1024*1024) throw new Error();
      const next=parseUserBackup(await file.text());
      if (selected===selectedFile.current) setPreview(next);
    } catch {
      if (selected===selectedFile.current) setError("Файл не похож на поддерживаемую резервную копию Lingva Coach.");
    }
  }
  return <dialog className="modal sync-dialog" ref={modal} aria-labelledby="sync-heading" onCancel={event=>{event.preventDefault();onClose();}}>
    <div className="modal-heading">
      <h2 id="sync-heading"><Cloud size={22}/> Синхронизация</h2>
      <button className="icon" type="button" aria-label="Закрыть синхронизацию" onClick={onClose}><X size={21}/></button>
    </div>
    <div className="sync-content">
      <p>Синхронизируются словари, наборы, статистика обучения, результаты тестирования и история диалогов. Настройки сохраняются на этом устройстве.</p>
      <div><strong>Аккаунт ChatGPT</strong><p>{status.account ?? "Аккаунт не подтверждён"}</p>
        {status.state==="sign-in" && <a href="/signin-with-chatgpt?return_to=%2F" target="_top">Войти через ChatGPT</a>}
      </div>
      <div aria-live="polite"><span className="sync-state"><SyncIcon status={status}/>{states[status.state].label}</span>
        {status.last && <p>Последняя синхронизация <time dateTime={status.last}>{new Date(status.last).toLocaleString("ru")}</time></p>}
        {status.message && <p>{status.message}</p>}
      </div>
      <label className="sync-line">Автоматическая синхронизация
        <input type="checkbox" role="switch" checked={automatic} onChange={event=>onAutomatic(event.target.checked)}/>
      </label>
      <dl>{["Английские слова","Китайские слова","Наборы","Ожидают отправки"].map((label,index)=><div className="sync-line" key={label}>
        <dt>{label}</dt><dd>{counts[index]}</dd>
      </div>)}</dl>
      <button className="button sync-now" type="button" onClick={onSync} disabled={status.state==="syncing" || status.state==="offline"}>
        <RefreshCw size={18} className={status.state==="syncing" ? "spin" : undefined}/> Синхронизировать сейчас
      </button>
      {!!status.conflicts?.length && <details><summary>Конфликты данных ({status.conflicts.length})</summary>
        <p>Сохранены оба варианта. Действующее значение остаётся в словаре.</p>
        <button className="button" type="button" onClick={()=>downloadUserBackup(JSON.stringify({format:"lingua-coach-sync-conflicts",version:1,conflicts:status.conflicts},null,2),"sync-conflicts")}>Скачать конфликтующие версии</button>
      </details>}
      <div className="sync-backup">
        <strong>Резервное копирование</strong>
        <button className="button" type="button" onClick={()=>void download()}><Download size={17}/> Создать резервную копию</button>
        <input type="file" accept="application/json,.json" hidden ref={input} onChange={event=>{
          const file=event.target.files?.[0];
          event.target.value="";
          if (file) void read(file);
        }}/>
        <button className="button" type="button" onClick={()=>input.current?.click()}><Upload size={17}/> Восстановить из копии</button>
        {proposed && <div className="sync-preview">
          <p>После объединения: {totals(proposed.value).join(" / ")} (английские / китайские / наборы).</p>
          {!!proposed.conflicts.length && <p>При совпадении поля сохраняется текущее значение. Другие варианты остаются в исходном файле.</p>}
          <button className="button" type="button" onClick={()=>{
            if (!onRestore(proposed.value)) {setError("Не удалось записать данные.");return;}
            setPreview(undefined);setError("");
          }}>Объединить данные</button>
          <button className="text-button" type="button" onClick={()=>setPreview(undefined)}>Отмена</button>
        </div>}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  </dialog>;
}
