import {applyChanges,changesBetween,fromRecords,sharedKey,toRecords,type Change,type Conflict,type Records,type UserData} from "./sync-state";

export type SyncStatus={state:"pending"|"syncing"|"ready"|"offline"|"error"|"sign-in";account?:string;last?:string;pending:number;message?:string;conflicts?:Conflict[]};
type Batch={operation:string;changes:Change[]};
type Journal={version?:number;owner?:string;cursor:number;records:Records;baseline:Records;pending:Batch[];conflicts:Conflict[];
  last?:string;started:boolean;projection?:{before:Records;after:Records}};
type Delivery={owner:string;email:string|null;events:{seq:number;changes:Change[]}[];more:boolean};
const newJournal=():Journal=>({version:2,cursor:0,records:{},baseline:{},pending:[],conflicts:[],started:false});
const endpoint="/api/sync";

function openDatabase():Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open("lingua-coach-sync",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("sync");
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}

async function readLocal<T>(key:string):Promise<T|undefined> {
  const db=await openDatabase();
  try {
    return await new Promise((resolve,reject)=>{
      const req=db.transaction("sync").objectStore("sync").get(key);
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  } finally {db.close();}
}
async function writeLocal(key:string,value:unknown) {
  const db=await openDatabase();
  try {
    await new Promise<void>((resolve,reject)=>{
      const txn=db.transaction("sync","readwrite");
      txn.objectStore("sync").put(value,key);
      txn.oncomplete=()=>resolve();
      txn.onabort=()=>reject(txn.error);
    });
  } finally {db.close();}
}

export async function pendingSyncBackup() {
  const journal=await readLocal<Journal>("journal");
  return journal?.pending ?? [];
}

export function queueChanges(changes:Change[]):Batch[] {
  const batches:Batch[]=[];
  const encoder=new TextEncoder();
  let current:Change[]=[],bytes=0;
  for (const change of changes) {
    const size=encoder.encode(JSON.stringify(change)).length;
    if (size>950_000) throw new Error("Одна запись слишком велика для синхронизации. Локальная копия сохранена.");
    if (current.length>=100 || bytes+size>950_000) {
      batches.push({operation:crypto.randomUUID(),changes:current});current=[];bytes=0;
    }
    current.push(change);bytes+=size;
  }
  if (current.length) batches.push({operation:crypto.randomUUID(),changes:current});
  return batches;
}

type Callbacks={read:()=>UserData; apply:(value:UserData)=>boolean; safe:()=>boolean; report:(status:SyncStatus)=>void};

export class SyncClient {
  private running=false;
  private scheduled?:ReturnType<typeof setTimeout>;
  private failures=0;
  private automatic=true;
  private disposed=false;
  private status:SyncStatus={state:"pending",pending:0};

  constructor(private callbacks:Callbacks) {}

  private report(update:Partial<SyncStatus>) {
    this.status={...this.status,...update};
    if (!this.disposed) this.callbacks.report(this.status);
  }

  start(automatic:boolean) {
    this.automatic=automatic;
    window.addEventListener("online",this.changed);
    window.addEventListener("offline",this.changed);
    document.addEventListener("visibilitychange",this.changed);
    this.changed();
    return ()=>{
      this.disposed=true;
      clearTimeout(this.scheduled);
      window.removeEventListener("online",this.changed);
      window.removeEventListener("offline",this.changed);
      document.removeEventListener("visibilitychange",this.changed);
    };
  }

  setAutomatic(value:boolean) {
    this.automatic=value;
    this.changed();
  }

  resumeProjection() {
    if (this.status.state==="pending" && this.status.message) this.changed();
  }

  changed=()=>{
    if (this.disposed) return;
    clearTimeout(this.scheduled);
    if (!navigator.onLine) this.report({state:"offline"});
    else if (!this.running && this.status.state==="ready") this.report({state:"pending"});
    this.scheduled=setTimeout(()=>void this.run(false),650);
  };

  async run(manual=true) {
    if (this.running || this.disposed) return;
    this.running=true;
    clearTimeout(this.scheduled);
    if (manual && navigator.onLine) this.report({state:"syncing",message:undefined});
    try {
      if (navigator.locks) await navigator.locks.request("lingua-coach-sync",{ifAvailable:true},async lock=>{
        if (lock) await this.cycle(manual);
        else this.report({state:"pending"});
      });
      else await this.cycle(manual);
    } catch (error) {
      this.failures++;
      this.report({state:navigator.onLine ? "error" : "offline",message:error instanceof Error ? error.message : "Не удалось синхронизировать данные."});
    } finally {
      this.running=false;
      if (!this.disposed && this.automatic) {
        const delay=Math.min(300_000,45_000*2**Math.min(this.failures,3));
        this.scheduled=setTimeout(()=>void this.run(false),delay);
      }
    }
  }

  private async cycle(manual:boolean) {
    const j=await readLocal<Journal>("journal") ?? newJournal();
    if (j.version!==2) {
      await writeLocal("before-sync-v2",{journal:j,data:this.callbacks.read()});
      j.version=2;
      j.cursor=0;
      j.records={};
      j.conflicts=[];
      j.baseline=Object.fromEntries(Object.entries(j.baseline).filter(([entry])=>sharedKey(entry)));
      j.pending=j.pending.flatMap(batch=>{
        const changes=batch.changes.filter(change=>sharedKey(change.key));
        return changes.length ? [{...batch,changes}] : [];
      });
      if (j.projection) {
        j.projection.before=Object.fromEntries(Object.entries(j.projection.before).filter(([entry])=>sharedKey(entry)));
        j.projection.after=Object.fromEntries(Object.entries(j.projection.after).filter(([entry])=>sharedKey(entry)));
      }
      await writeLocal("journal",j);
    }
    this.report({last:j.last,conflicts:j.conflicts});
    const local=toRecords(this.callbacks.read());
    if (j.projection) {
      // A reload between committing the journal and writing the UI cache must
      // never be interpreted as deletion of data just downloaded.
      const applied=changesBetween(j.projection.after,local).length===0;
      if (!applied && changesBetween(j.projection.before,local).length!==0) {
        for (const change of changesBetween(j.projection.before,local)) {
          j.pending.push(...queueChanges([change]));
        }
      }
      j.baseline=local;
      j.projection=undefined;
    }
    if (!j.started) {
      await writeLocal("before-first-sync",this.callbacks.read());
      j.started=true;
      const initial=changesBetween({},local,true);
      j.pending.push(...queueChanges(initial));
    } else {
      j.pending.push(...queueChanges(changesBetween(j.baseline,local)));
    }
    j.baseline=local;
    await writeLocal("journal",j);
    this.report({pending:j.pending.reduce((count,batch)=>count+batch.changes.length,0)});
    if (!navigator.onLine) {this.report({state:"offline"});return;}
    if (!manual && (!this.automatic || document.hidden)) return;
    this.report({state:"syncing",message:undefined});

    const pull=async()=>{
      let more=true;
      while (more) {
        const response=await fetch(endpoint+"?v=2&since="+j.cursor,{cache:"no-store",signal:AbortSignal.timeout(15_000)});
        if (response.status===401) {this.report({state:"sign-in",account:undefined});return false;}
        if (!response.ok) throw new Error("Серверное хранилище недоступно.");
        const page=await response.json() as Delivery;
        if (typeof page.owner!=="string" || !Array.isArray(page.events)) throw new Error("Некорректный ответ сервера.");
        if (j.owner && j.owner!==page.owner) throw new Error("В этом браузере сохранены данные другого аккаунта. Войдите в прежний аккаунт или воспользуйтесь отдельным профилем браузера.");
        j.owner=page.owner;
        this.report({account:page.email ?? "ChatGPT"});
        for (const event of page.events) {
          applyChanges(j.records,event.changes,j.conflicts);
          j.cursor=event.seq;
        }
        more=page.more;
      }
      return true;
    };
    if (!await pull()) return;
    await writeLocal("journal",j);
    while (j.pending.length) {
      const batch=j.pending[0];
      const response=await fetch(endpoint+"?v=2",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...batch,owner:j.owner}),signal:AbortSignal.timeout(15_000)});
      if (!response.ok || (await response.json()).operation!==batch.operation) throw new Error("Сервер не подтвердил отправку. Изменения сохранены на устройстве.");
      j.pending.shift();
      await writeLocal("journal",j);
    }
    if (!await pull()) return;
    const current=this.callbacks.read();
    const currentRecords=toRecords(current);
    const newer=changesBetween(local,currentRecords);
    j.pending.push(...queueChanges(newer));
    j.baseline=currentRecords;
    if (!Object.keys(j.records).length && Object.keys(currentRecords).length) {
      throw new Error("Сервер не вернул подтверждённые данные. Локальная копия сохранена.");
    }
    const combined={...j.records};
    for (const batch of j.pending) applyChanges(combined,batch.changes,[]);
    const projected=fromRecords(combined,current);
    const target=toRecords(projected);
    if (changesBetween(currentRecords,target).length) {
      if (!this.callbacks.safe()) {
        await writeLocal("journal",j);
        this.report({state:"pending",message:"Полученные данные применятся после выхода из текущего упражнения или поля редактирования.",
          pending:j.pending.reduce((sum,batch)=>sum+batch.changes.length,0),conflicts:j.conflicts});
        return;
      }
      j.projection={before:currentRecords,after:target};
      await writeLocal("journal",j);
      if (!this.callbacks.safe() || changesBetween(currentRecords,toRecords(this.callbacks.read())).length) {
        j.projection=undefined;
        await writeLocal("journal",j);
        this.report({state:"pending"});
        return;
      }
      if (!this.callbacks.apply(projected)) throw new Error("Не удалось записать полученные данные в локальное хранилище.");
      j.baseline=target;
      j.projection=undefined;
    }
    this.failures=0;
    j.last=new Date().toISOString();
    await writeLocal("journal",j);
    this.report({state:j.pending.length ? "pending" : "ready",last:j.last,conflicts:j.conflicts,
      pending:j.pending.reduce((sum,batch)=>sum+batch.changes.length,0)});
  }
}
