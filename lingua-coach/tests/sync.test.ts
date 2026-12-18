import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {describe,expect,it} from "vitest";
import {handleSync,type SyncDatabase} from "../lib/sync-server";
import {applyChanges,changesBetween,fromRecords,toRecords,type Conflict,type Records,type UserData} from "../lib/sync-state";
import {queueChanges} from "../lib/sync-client";
import {initialStore} from "../lib/session";
import {recordLearningChanges} from "../lib/sync-learning";
import {recordTestResult} from "../lib/hanzi-test";
import {defaultVoiceSettings} from "../lib/voice-config";
import {parseUserBackup,mergeUserBackup} from "../lib/restore-backup";
import {serializeUserBackup} from "../lib/user-backup";

function data(id:string,translation:string):UserData {
  return {store:{...initialStore(),vocabulary:[{id,language:"English",term:"test",translation,example:""}]},
    voice:{settings:defaultVoiceSettings,history:[]}};
}
function database(sqlite:DatabaseSync):SyncDatabase {
  return {prepare(sql){
    const statement=sqlite.prepare(sql);
    let args:(string|number)[]=[];
    return {bind(...values){args=values;return this;},async run(){return statement.run(...args);},
      async all<T>(){return {results:statement.all(...args) as T[]};}};
  }};
}
const origin="https://test.invalid";
const call=(db:SyncDatabase,owner?:string,body?:unknown,since=0)=>handleSync(new Request(origin+"/api/sync?v=2&since="+since,{
  method:body ? "POST" : "GET",headers:{...(owner ? {"oai-authenticated-user-id":owner} : {}),
    ...(body ? {Origin:origin,"Content-Type":"application/json"} : {})},body:body ? JSON.stringify(body) : undefined,
}),db);

describe("Sites synchronization",()=>{
  it("applies the real SQL migration and isolates append-only batches, retries and cursors by identity",async()=>{
    const sqlite=new DatabaseSync(":memory:");
    sqlite.exec(readFileSync(new URL("../drizzle/0000_sync.sql",import.meta.url),"utf8"));
    const db=database(sqlite);
    sqlite.exec("INSERT INTO sync_batches(owner,operation,payload) VALUES ('archive-test','legacy','[]')");
    sqlite.exec(readFileSync(new URL("../drizzle/0001_sync_archive.sql",import.meta.url),"utf8"));
    expect(sqlite.prepare("SELECT count(*) FROM sync_batches_before_v2").get()).toEqual({"count(*)":1});
    const [batch]=queueChanges(changesBetween({},toRecords(data("a","проверка")),true));
    expect((await call(db)).status).toBe(401);
    expect((await call(db,"bob",{...batch,owner:"alice"})).status).toBe(409);
    expect((await call(db,"alice",{...batch,owner:"alice"})).status).toBe(200);
    await call(db,"alice",{...batch,owner:"alice"});
    const {events}=await (await call(db,"alice")).json();
    expect(events).toHaveLength(1);
    expect((await (await call(db,"bob")).json()).events).toEqual([]);
    expect((await (await call(db,"alice",undefined,events[0].seq)).json()).events).toEqual([]);
    sqlite.close();
  });
  it("merges two imports by normalized word, keeps independent changes and prevents stale resurrection",()=>{
    const first=data("a","проверка"),second=data("b","экзамен");
    const remote:Records={},conflicts:Conflict[]=[];
    applyChanges(remote,changesBetween({},toRecords(first),true),conflicts);
    applyChanges(remote,changesBetween({},toRecords(second),true),conflicts);
    const unified=fromRecords(remote,first);
    expect(unified.store.vocabulary).toHaveLength(1);
    expect(unified.store.vocabulary[0].id).toBe("a");
    expect(unified.store.vocabulary[0].translationDetails?.variants.map(item=>item.text).sort()).toEqual(["проверка","экзамен"]);
    const base=toRecords(unified);
    const version=structuredClone(unified);
    const other=structuredClone(unified);
    version.store.vocabulary[0].example="A real test.";
    other.store.vocabulary[0].savedSynonyms=["trial"];
    applyChanges(remote,changesBetween(base,toRecords(version)),conflicts);
    applyChanges(remote,changesBetween(base,toRecords(other)),conflicts);
    expect(fromRecords(remote,first).store.vocabulary[0]).toMatchObject({example:"A real test.",savedSynonyms:["trial"]});
    const deleted=fromRecords(remote,first);
    deleted.store.vocabulary=[];
    applyChanges(remote,changesBetween({...remote},toRecords(deleted)),conflicts);
    applyChanges(remote,changesBetween({},toRecords(second),true),conflicts);
    expect(fromRecords(remote,first).store.vocabulary).toEqual([]);
    expect(conflicts).toEqual([]);
  });
  it("remaps set membership and protects cards when a set is removed",()=>{
    const first=data("a","проверка"),second=data("b","экзамен");
    for (const [source,setId,cardId] of [[first,"set-a","a"],[second,"set-b","b"]] as const) {
      source.store.cardSets={
        sets:[{id:setId,name:"Экзамен",language:"en",createdAt:"",updatedAt:""}],
        links:[{setId,cardId,addedAt:""}],filters:{"en:dialogue":[setId]},
      };
    }
    const remote:Records={},conflicts:Conflict[]=[];
    applyChanges(remote,changesBetween({},toRecords(first),true),conflicts);
    applyChanges(remote,changesBetween({},toRecords(second),true),conflicts);
    const combined=fromRecords(remote,first);
    expect(combined.store.cardSets?.sets).toHaveLength(1);
    expect(combined.store.cardSets?.links).toEqual([{setId:"set-a",cardId:"a",addedAt:""}]);
    expect(combined.store.cardSets?.filters["en:dialogue"]).toEqual(["set-a"]);
    const changed={...combined,store:{...combined.store,cardSets:{sets:[],links:[],filters:{}}}};
    applyChanges(remote,changesBetween(toRecords(combined),toRecords(changed)),conflicts);
    expect(fromRecords(remote,first).store.vocabulary).toHaveLength(1);
    expect(fromRecords(remote,first).store.cardSets?.links).toEqual([]);
  });
  it("preserves local preferences and the current dialog, excluding legacy entries from replay",()=>{
    const first=data("a","проверка"),second=data("b","экзамен");
    first.store.settings={...first.store.settings,level:"A2"};
    second.store.settings={...second.store.settings,level:"C1"};
    first.store.theme="dark";
    first.store.draft="Мой черновик";
    first.voice={...first.voice,settings:{...first.voice.settings,voice:"onyx"}};
    const records=toRecords(first),conflicts:Conflict[]=[];
    applyChanges(records,[
      {key:'["settings","level"]',before:"A1",after:"C1"},
      {key:'["voiceSettings","voice"]',before:"onyx",after:"nova"},
      {key:'["store","dialog"]',before:null,after:{session:null,draft:"Другой черновик"}},
      ...changesBetween({},toRecords(second),true),
    ],conflicts);
    const result=fromRecords(records,first);
    expect(result.store.settings.level).toBe("A2");
    expect(result.store.draft).toBe("Мой черновик");
    expect(result.store.session).toBe(first.store.session);
    expect(result.store.theme).toBe("dark");
    expect(result.voice.settings.voice).toBe("onyx");
    expect(conflicts).toEqual([]);
  });
  it("merges legacy counters conservatively and adds stable new events exactly once",()=>{
    const first=data("a","проверка"),second=data("b","экзамен");
    first.store.stats={a:{shown:10,success:3,failed:1,lastUsed:"2026-11-28T00:00:00Z"}};
    second.store.stats={b:{shown:4,success:4,failed:0,lastUsed:"2026-11-29T00:00:00Z"}};
    const records:Records={},conflicts:Conflict[]=[];
    applyChanges(records,changesBetween({},toRecords(first),true),conflicts);
    applyChanges(records,changesBetween({},toRecords(second),true),conflicts);
    const local=fromRecords(records,first);
    expect(local.store.stats.a).toEqual({shown:10,success:4,failed:1,lastUsed:"2026-11-29T00:00:00Z"});
    const left=recordLearningChanges(local.store,{...local.store,stats:{a:{...local.store.stats.a,shown:11}}});
    const right=recordLearningChanges(local.store,{...local.store,stats:{a:{...local.store.stats.a,shown:11}}});
    const a=changesBetween(toRecords(local),toRecords({...local,store:left}));
    const b=changesBetween(toRecords(local),toRecords({...local,store:right}));
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
    applyChanges(records,[...a,...b,...a],conflicts);
    const merged=fromRecords(records,local);
    expect(merged.store.stats.a.shown).toBe(12);
    expect(changesBetween(records,toRecords(merged))).toEqual([]);
    expect(conflicts).toEqual([]);
  });
  it("merges legacy primary examples and does not reintroduce deleted examples and translations",()=>{
    const first=data("a","проверка"),second=data("b","экзамен");
    first.store.vocabulary[0].example="First example.";
    second.store.vocabulary[0].example="Second example.";
    const records:Records={},conflicts:Conflict[]=[];
    for (const value of [first,second]) applyChanges(records,changesBetween({},toRecords(value),true),conflicts);
    const local=fromRecords(records,first);
    expect(local.store.vocabulary[0].examples?.map(item=>item.text).sort()).toEqual(["First example.","Second example."]);
    const changed=structuredClone(local);
    const word=changed.store.vocabulary[0];
    word.examples=word.examples!.filter(item=>item.text!=="First example.");
    word.example="Second example.";
    word.translationDetails!.variants=word.translationDetails!.variants.filter(item=>item.text!=="проверка");
    applyChanges(records,changesBetween(toRecords(local),toRecords(changed)),conflicts);
    applyChanges(records,changesBetween({},toRecords(first),true),conflicts);
    const restored=fromRecords(records,first).store.vocabulary[0];
    expect(restored.examples?.map(item=>item.text)).toEqual(["Second example."]);
    expect(restored.translationDetails?.variants.map(item=>item.text)).toEqual(["экзамен"]);
    expect(conflicts).toEqual([]);
  });
  it("retains independent test attempts and merges dialogue branches with the same legacy message index",()=>{
    const first=data("a","проверка"),second=data("a","проверка");
    first.store.hanziNotebook={category:"single",cards:[],lessons:{},testResults:[recordTestResult("休","passed",0,0,[],0)]};
    second.store.hanziNotebook={...first.store.hanziNotebook,testResults:[recordTestResult("休","passed",0,0,[],0)]};
    const dialogue={id:"chat",title:"Чат",topic:"Личный опыт" as const,started:"2026-11-30",
      settings:first.store.settings,words:[],messages:[{id:"chat-0",text:"First",role:"learner" as const}]};
    first.store.dialogues=[dialogue];
    second.store.dialogues=[{...dialogue,messages:[{id:"chat-0",text:"Second",role:"learner"}]}];
    const records:Records={},conflicts:Conflict[]=[];
    for (const value of [first,second,first]) applyChanges(records,changesBetween({},toRecords(value),true),conflicts);
    const restored=fromRecords(records,first);
    expect(restored.store.hanziNotebook?.testResults).toHaveLength(2);
    expect(restored.store.dialogues?.[0].messages.map(item=>item.text).sort()).toEqual(["First","Second"]);
    expect(conflicts).toEqual([]);
  });
  it("merges Chinese associations and keeps removed translations out of late imports",()=>{
    const first=data("a","проверка"),second=data("a","проверка");
    const card={id:"person",char:"人",pinyin:"rén",meaning:"человек",language:"Русский" as const,parts:[],savedAt:"2026-11-30",associations:[]};
    for (const [source,translation,id,text,mode] of [[first,"человек","one","Один образ","one"],[second,"люди","two","Второй образ","all"]] as const) {
      source.store.hanziNotebook={category:"single",cards:[{...card,associations:[{id,text,language:"Русский",savedAt:"2026-11-30"}]}],
        translations:{人:translation},lessons:{},associationMode:mode};
    }
    const records:Records={},conflicts:Conflict[]=[];
    for (const value of [first,second]) applyChanges(records,changesBetween({},toRecords(value),true),conflicts);
    const merged=fromRecords(records,first);
    expect(merged.store.hanziNotebook?.translations?.人.split(", ").sort()).toEqual(["люди","человек"]);
    expect(merged.store.hanziNotebook?.cards[0].associations).toHaveLength(2);
    expect(merged.store.hanziNotebook?.associationMode).toBe("one");
    expect(fromRecords(records,second).store.hanziNotebook?.associationMode).toBe("all");
    const updated=structuredClone(merged);
    updated.store.hanziNotebook!.translations!.人="люди";
    applyChanges(records,changesBetween(toRecords(merged),toRecords(updated)),conflicts);
    applyChanges(records,changesBetween({},toRecords(first),true),conflicts);
    expect(fromRecords(records,first).store.hanziNotebook?.translations?.人).toBe("люди");
    expect(conflicts).toEqual([]);
  });
  it("validates and previews an additive restore without modifying either input",()=>{
    const first=data("a","проверка"),other=data("b","экзамен");
    const exported=serializeUserBackup(other.store,other.voice.settings,other.voice.history);
    expect(()=>parseUserBackup('{"version":1}')).toThrow();
    const result=mergeUserBackup(first,parseUserBackup(exported));
    expect(first.store.vocabulary[0].translation).toBe("проверка");
    expect(result.value.store.vocabulary[0].translationDetails?.variants).toHaveLength(2);
  });
});
