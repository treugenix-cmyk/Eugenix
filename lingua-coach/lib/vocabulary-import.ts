import type { Settings, Word } from "./schema";
import { suggestionKey } from "./dictionary-suggestions";
import { sessionLanguage } from "./voice-config";
import { normalize } from "./vocabulary";

export const maxImportBytes = 5_000_000;
const maxRows = 10_000;
type SourceRow = {line:number; cells:unknown[]; sheet?:string; error?:string; json?:boolean};
type Fields = Pick<Word,"term"|"translation"|"example">;
export type ImportRow = SourceRow & Fields & {translations:string[];examples:string[];status:"new"|"duplicate"|"error"};

const cleanText = (input:string) => input.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
const wordHeader = /^(word|term|слово|выражение)$/iu;
const translationHeader = /^(translation|перевод)$/iu;

function readDelimited(text:string,separator:string):SourceRow[] {
  const rows:SourceRow[]=[];
  let cells:string[]=[];
  let value="", error="";
  let quoted=false, closed=false;
  let line=1, startLine=1;

  function finishCell() {
    cells.push(value.trim());
    value="";closed=false;
  }
  function finishRow() {
    if (rows.length===maxRows) throw new Error("Список содержит больше 10 000 строк.");
    finishCell();
    rows.push({line:startLine,cells,...(error ? {error} : {})});
    cells=[];error="";startLine=line;
  }

  for (let index=0;index<text.length;index++) {
    const char=text[index];
    if (quoted) {
      if (char==='"' && text[index+1]==='"') {value+='"';index++;}
      else if (char==='"') {quoted=false;closed=true;}
      else {value+=char;if (char==="\n") line++;}
    } else if (char==="\n") {line++;finishRow();}
    else if (char===separator) finishCell();
    else if (char==='"' && !closed && !value.trim()) {quoted=true;value="";}
    else if (char==='"' || closed) {
      if (char.trim()) error="Некорректные кавычки в таблице.";
    } else value+=char;
  }
  if (quoted) error="Не закрыты кавычки в таблице.";
  finishRow();
  return rows;
}

export function readTextImport(input:string,format:"txt"|"csv"|"json"="txt"):SourceRow[] {
  const text=cleanText(input);
  if (new Blob([text]).size>maxImportBytes) throw new Error("Размер списка превышает 5 МБ.");
  if (format==="json") {
    let data:unknown;
    try {data=JSON.parse(text);} catch {throw new Error("Некорректный JSON. Проверьте синтаксис файла.");}
    if (!Array.isArray(data)) throw new Error("В JSON ожидается массив объектов со свойствами word и translation.");
    if (data.length>maxRows) throw new Error("Список содержит больше 10 000 строк.");
    return data.map((value,index):SourceRow=>{
      if (!value || typeof value!=="object" || Array.isArray(value)) return {line:index+1,cells:[],error:"Ожидается объект со свойством word."};
      const row=value as Record<string,unknown>;
      if (typeof row.word!=="string" || !row.word.trim()) return {line:index+1,cells:[],error:"Свойство word должно содержать слово или выражение."};
      return {line:index+1,cells:[row.word,row.translations ?? row.translation,row.examples ?? row.example],json:true};
    });
  }
  const firstLine=text.split("\n").find(line=>line.trim()) ?? "";
  const unquoted=firstLine.replace(/"(?:[^"]|"")*"/g,"");
  if (unquoted.includes("\t")) return readDelimited(text,"\t");
  if (format==="csv") return readDelimited(text,unquoted.includes(";") ? ";" : ",");
  const lines=text.split("\n",maxRows+1);
  if (lines.length>maxRows) throw new Error("Список содержит больше 10 000 строк.");
  return lines.map((line,index)=>{
    const separator=/;|\s*[—–]\s*|\s+-\s+/.exec(line);
    if (!separator) return {line:index+1,cells:[line]};
    const term=line.slice(0,separator.index);
    const rest=line.slice(separator.index+separator[0].length);
    const exampleStart=rest.indexOf(";");
    return {line:index+1,cells:exampleStart<0 ? [term,rest] : [term,rest.slice(0,exampleStart),rest.slice(exampleStart+1)]};
  });
}

export async function readVocabularyFile(file:Pick<File,"name"|"size"|"text"|"arrayBuffer">,columns=3):Promise<SourceRow[]> {
  if (file.size>maxImportBytes) throw new Error("Файл превышает 5 МБ.");
  const ext=file.name.toLowerCase().split(".").at(-1);
  if (ext==="txt" || ext==="csv" || ext==="json") return readTextImport(await file.text(),ext);
  if (ext!=="xlsx" && ext!=="xls") throw new Error("Выберите файл XLS, XLSX, CSV, JSON или TXT.");

  const buffer=await file.arrayBuffer();
  const head=new Uint8Array(buffer,0,Math.min(buffer.byteLength,8));
  const ole=[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1].every((byte,index)=>head[index]===byte);
  const zip=head[0]===0x50 && head[1]===0x4b && head[2]===0x03 && head[3]===0x04;
  const biff=head[0]===0x09 && [0x00,0x02,0x04,0x08].includes(head[1]);
  if (ext==="xlsx" ? !zip : !ole && !biff) throw new Error("Файл не похож на книгу Excel выбранного формата.");

  const {read,utils}=await import("@e965/xlsx");
  const workbook=read(buffer,{sheetRows:maxRows+1,cellFormula:false,cellHTML:false});
  const rows:SourceRow[]=[];
  for (const name of workbook.SheetNames) {
    const sheet=workbook.Sheets[name];
    if (!sheet?.["!ref"]) continue;
    const range=utils.decode_range(sheet["!ref"]);
    const fullRange=utils.decode_range(sheet["!fullref"] ?? sheet["!ref"]);
    if (fullRange.e.r>=maxRows || rows.length+range.e.r-range.s.r+1>maxRows) {
      throw new Error("Книга содержит больше 10 000 строк.");
    }

    for (let row=range.s.r;row<=range.e.r;row++) {
      const cells=Array.from({length:columns},(_,offset)=>{
        const cell=sheet[utils.encode_cell({r:row,c:offset})];
        return cell?.t==="e" ? {} : cell?.w ?? cell?.v;
      });
      rows.push({line:row+1,sheet:name,cells});
    }
  }
  return rows;
}

function splitExamples(text:string,language:Settings["target"]):string[] {
  // Protect periods that cannot reliably be treated as sentence boundaries by ICU alone.
  const protectedText=text.replace(/\b(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|vs|e\.g|i\.e|etc)\.|\b(?:[A-Z]\.){1,}(?=\s+[A-Z])|(?<=\d)\.(?=\d)/giu,
    match=>match.replaceAll(".","\uE000"));
  const segmenter=new Intl.Segmenter(sessionLanguage(language),{granularity:"sentence"});
  return [...segmenter.segment(protectedText)].map(({segment})=>segment.replaceAll("\uE000","."));
}

function uniqueItems(items:string[]):string[] {
  const seen=new Set<string>();
  return items.flatMap(item=>{
    const text=item.trim();
    const key=suggestionKey(text);
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [text];
  });
}

export function previewImport(source:SourceRow[],existing:Word[],language:Settings["target"]):ImportRow[] {
  const keySet=new Set(existing.filter(word=>word.language===language).map(word=>normalize(word.term)));
  const started=new Set<string|undefined>();
  const rows:ImportRow[]=[];
  if (source.length>maxRows) throw new Error("Список содержит больше 10 000 строк.");
  for (const row of source) {
    const [rawTerm,rawTranslation,rawExample]=row.cells;
    const term=typeof rawTerm==="string" ? rawTerm.trim().replace(/\s+/g," ") : "";
    const translation=typeof rawTranslation==="string" ? rawTranslation.trim() : "";
    const example=typeof rawExample==="string" ? rawExample.trim() : "";
    const blank=row.cells.every(cell=>cell==null || (typeof cell==="string" && !cell.trim()));
    if (blank && !row.error) continue;
    const first=!started.has(row.sheet);
    started.add(row.sheet);
    if (first && !row.json && !row.error && wordHeader.test(term) && translationHeader.test(translation)) continue;

    const translations=uniqueItems(Array.isArray(rawTranslation) ? rawTranslation.filter(item=>typeof item==="string") : translation.split(","));
    const examples=uniqueItems(Array.isArray(rawExample) ? rawExample.filter(item=>typeof item==="string") : splitExamples(example,language));
    const fields={term,translation,example,translations,examples};
    let error=row.error;
    if (!error && !term) error="Укажите слово или выражение.";
    if (!error && [rawTranslation,rawExample].some(cell=>cell!=null && typeof cell!=="string" && !(row.json && Array.isArray(cell) && cell.every(item=>typeof item==="string")))) error="Перевод и пример должны быть текстом.";
    if (!error && (term.length>120 || translations.some(item=>item.length>240) || examples.some(item=>item.length>600))) error="Максимум 120 символов для слова, 240 для перевода и 600 для примера.";
    if (error) {rows.push({...row,...fields,error,status:"error"});continue;}
    const key=normalize(term);
    const status=keySet.has(key) ? "duplicate" : "new";
    rows.push({...row,...fields,status});
    keySet.add(key);
  }
  return rows;
}

export function importWords(rows:ImportRow[],language:Settings["target"],native:Settings["native"]="Русский"):Word[] {
  const translationLanguage=sessionLanguage(native) as NonNullable<Word["translationDetails"]>["language"];
  return rows.filter(row=>row.status==="new").map(({term,translations,examples})=>({
    id:crypto.randomUUID(),term,translation:translations[0] ?? "",example:examples[0] ?? "",language,
    ...(translations.length ? {translationDetails:{language:translationLanguage,variants:translations.map(text=>({text,kind:"translation"}))}} : {}),
    ...(examples.length ? {examples:examples.map(text=>({text,translation:""}))} : {}),
  }));
}
