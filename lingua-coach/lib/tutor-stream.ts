// Structured Outputs emits "reply" first. Decode only its JSON string,
// keeping unfinished escape sequences and metadata out of the visible text.
export function streamedReply(json:string):string {
  const prefix=/^\s*\{\s*"reply"\s*:\s*"/.exec(json);
  if (!prefix) return "";
  const input=json.slice(prefix[0].length);
  return partialString(input);
}

function partialString(input:string):string {
  const valid=/^(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*/.exec(input)?.[0] ?? "";
  try {return (JSON.parse('"'+valid+'"') as string).replace(/[\uD800-\uDBFF]$/u,"");}
  catch {return "";}
}

export function streamedQuestion(json:string):{analysis:unknown;question:string}|null {
  const fields=/^\s*\{\s*"reply"\s*:\s*"(?:[^"\\]|\\.)*"\s*,\s*"wordAnalysis"\s*:\s*(\[(?:"(?:[^"\\]|\\.)*"|[^"\]])*\])\s*,\s*"nextQuestion"\s*:\s*"/.exec(json);
  if (!fields) return null;
  try {return {analysis:JSON.parse(fields[1]),question:partialString(json.slice(fields[0].length))};}
  catch {return null;}
}

export function speechPhrases(text:string,language:string,final=false):{phrases:string[];rest:string} {
  const protectedText=text.replace(/\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|e\.g|i\.e)\./giu,match=>match.replaceAll(".","\uE000"));
  const segments=typeof Intl.Segmenter==="function"
    ? Array.from(new Intl.Segmenter(language,{granularity:"sentence"}).segment(protectedText),item=>item.segment.replaceAll("\uE000","."))
    : protectedText.split(/(?<=[.!?。！？])\s+/u).map(item=>item.replaceAll("\uE000","."));
  const phrases=final ? segments : segments.slice(0,-1);
  let rest=final ? "" : segments.at(-1) ?? "";
  const pause=/[,;:，、؛]\s*/gu;
  while (rest.length>220) {
    const split=Array.from(rest.slice(0,220).matchAll(pause)).at(-1);
    if (!split || (split.index ?? 0)<60) break;
    const end=(split.index ?? 0)+split[0].length;
    phrases.push(rest.slice(0,end));rest=rest.slice(end);
  }
  return {phrases:phrases.map(phrase=>phrase.trim()).filter(Boolean),rest};
}
