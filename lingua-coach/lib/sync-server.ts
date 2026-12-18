import {z} from "zod";
import {sharedKey,syncChanges, SYNC_PAGE} from "./sync-state";

type Statement={
  bind(...args:(string|number)[]):Statement;
  run():Promise<unknown>;
  all<T>():Promise<{results:T[]}>;
};
export type SyncDatabase={prepare(sql:string):Statement};
const requestSchema=z.object({owner:z.string(),operation:z.uuid(),changes:syncChanges});
const respond=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const maxBytes=1024*1024;

export async function handleSync(request:Request,db?:SyncDatabase) {
  if (!db) return respond({code:"unavailable"},503);
  // Only the Sites Worker exposes this endpoint. Sites dispatch owns these headers.
  const owner=request.headers.get("oai-authenticated-user-id");
  if (!owner) return respond({code:"sign-in"},401);
  if (new URL(request.url).searchParams.get("v")!=="2") return respond({code:"upgrade-required"},409);
  try {
    if (request.method==="POST") {
      if (request.headers.get("Origin")!==new URL(request.url).origin ||
        !request.headers.get("Content-Type")?.startsWith("application/json")) return respond({code:"origin"},403);
      // Bound the body even when Content-Length is absent.
      const reader=request.body?.getReader();
      if (!reader) return respond({code:"invalid"},400);
      const decoder=new TextDecoder();
      let raw="",bytes=0;
      while (true) {
        const chunk=await reader.read();
        if (chunk.done) break;
        bytes+=chunk.value.length;
        if (bytes>maxBytes) {await reader.cancel();return respond({code:"too-large"},413);}
        raw+=decoder.decode(chunk.value,{stream:true});
      }
      let body:unknown;
      try {body=JSON.parse(raw+decoder.decode());} catch {return respond({code:"invalid"},400);}
      const parsed=requestSchema.safeParse(body);
      if (!parsed.success) return respond({code:"invalid"},400);
      if (parsed.data.owner!==owner) return respond({code:"account-changed"},409);
      if (parsed.data.changes.some(change=>!sharedKey(change.key))) return respond({code:"local-only"},400);
      await db.prepare("INSERT INTO sync_batches (owner,operation,payload) VALUES (?,?,?) ON CONFLICT(owner,operation) DO NOTHING")
        .bind(owner,parsed.data.operation,JSON.stringify(parsed.data.changes)).run();
      return respond({operation:parsed.data.operation});
    }
    if (request.method!=="GET") return respond({code:"method"},405);
    const since=Number(new URL(request.url).searchParams.get("since") ?? "0");
    if (!Number.isSafeInteger(since) || since<0) return respond({code:"cursor"},400);
    const {results}=await db.prepare("SELECT seq, operation, payload, recorded_at AS recordedAt FROM sync_batches WHERE owner=? AND seq>? ORDER BY seq LIMIT ?")
      .bind(owner,since,SYNC_PAGE).all<{seq:number;operation:string;payload:string;recordedAt:string}>();
    const events=results.map(({payload,...row})=>({...row,changes:(JSON.parse(payload) as {key:string}[]).filter(change=>sharedKey(change.key))}));
    return respond({owner,email:request.headers.get("oai-authenticated-user-email"),events,more:results.length===SYNC_PAGE});
  } catch {
    return respond({code:"unavailable"},503);
  }
}
