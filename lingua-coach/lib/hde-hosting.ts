const root="https://api.github.com/repos/treugenix-cmyk/codex-workspace/contents/hde/1.0/data/characters/";
const ref="400e9ed712cef51406aca4df217c4caf35d1340e";
export const hdeRecordPrefix="/hde/1.0/data/characters/";

export async function handleHdeRecords(request:Request,path:string,env:{HDE_GITHUB_TOKEN?:string}) {
  const name=path.slice(hdeRecordPrefix.length);
  if (!/^[0-9A-F]{4,6}\.json$/.test(name)) return new Response(null,{status:404});
  if (request.method!=="GET") return new Response(null,{status:405});
  if (!request.headers.get("oai-authenticated-user-id")) return new Response(null,{status:401});
  if (!env.HDE_GITHUB_TOKEN) return new Response(null,{status:503});
  try {
    const response=await fetch(root+name+"?ref="+ref,{
      headers:{Accept:"application/vnd.github.raw+json",Authorization:"Bearer "+env.HDE_GITHUB_TOKEN,
        "User-Agent":"Lingva-Coach-HDE","X-GitHub-Api-Version":"2022-11-28"},
      redirect:"error",signal:AbortSignal.timeout(8000),
    });
    if (!response.ok) return new Response(null,{status:response.status===404 ? 404 : 503});
    return new Response(response.body,{headers:{"Content-Type":"application/json","Cache-Control":"private, max-age=86400"}});
  } catch {
    return new Response(null,{status:503});
  }
}
