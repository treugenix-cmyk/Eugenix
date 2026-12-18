import {cleanTranslation,mnemonicKey,restoreNotebook,updateCardAssociation,type HanziNotebook} from "./hanzi-mnemonics";
import {exampleFor,selectedExampleTexts,writeExample} from "./hanzi-examples";
import {characters} from "./hanzi";
import {isCatalogCharacter} from "./hanzi-test";
import {readTextImport,readVocabularyFile} from "./vocabulary-import";

type Source=ReturnType<typeof readTextImport>;
export async function readHanziFile(file:File):Promise<Source> {
  const ext=file.name.toLowerCase().split(".").at(-1);
  if (ext==="txt" || ext==="csv") {
    if (file.size>5_000_000) throw new Error("Файл превышает 5 МБ.");
    return readTextImport(await file.text(),"csv");
  }
  if (ext!=="xlsx") throw new Error("Поддерживаются TXT, CSV и XLSX.");
  return readVocabularyFile(file,6);
}
export function previewHanziImport(rows:Source,notebook:HanziNotebook) {
  const existing=new Map(restoreNotebook(notebook).cards.map(card=>[card.char,card.associations[0]]));
  const seen=new Set(existing.keys());
  return rows.flatMap(({cells,error,line})=>{
    const [char="",pinyin="",translation="",association="",example="",exampleTranslation=""]=cells.map(cell=>String(cell ?? "").trim());
    if (!error && (!cells.some(Boolean) || /^(иероглиф( или слово)?|слово|character|hanzi|word|中文)$/iu.test(char))) return [];
    const normalized=char.normalize("NFKC");
    const meaning=cleanTranslation(translation);
    const invalid=error || cells.some(cell=>typeof cell==="object" && cell!==null) || cells.slice(6).some(Boolean) ||
      !/^\p{Script=Han}{1,24}$/u.test(normalized) || !pinyin || pinyin.length>150 || !meaning || meaning.length>300 || association.length>280 || example.length>1000 || exampleTranslation.length>1000;
    const status=invalid ? "error" : seen.has(normalized) ? "duplicate" : "new";
    if (!invalid) seen.add(normalized);
    const updatesAssociation=status==="duplicate" && !!mnemonicKey(association) && mnemonicKey(association)!==mnemonicKey(existing.get(normalized)?.text ?? "");
    return [{line,char:normalized,pinyin,meaning,association,example,exampleTranslation,status,updatesAssociation} as const];
  });
}
export function mergeHanziImport(notebook:HanziNotebook,rows:ReturnType<typeof previewHanziImport>,merge:boolean):HanziNotebook {
  notebook=restoreNotebook(notebook);
  const cards=[...notebook.cards];
  const indexByWord=new Map(cards.map((card,index)=>[card.char,index]));
  const translations={...notebook.translations};
  let result=notebook;
  for (const row of rows) {
    if (row.status==="error") continue;
    const {char,pinyin,meaning,association,example,exampleTranslation}=row;
    const index=indexByWord.get(char);
    if (index!==undefined && !merge) continue;
    const savedAt=new Date().toISOString();
    const old=index===undefined ? undefined : cards[index];
    const updated=old && (updateCardAssociation([old],old.id,association,"Русский")?.[0] ?? old);
    const associations=updated?.associations ?? (mnemonicKey(association) ? [{id:crypto.randomUUID(),text:association,language:"Русский" as const,savedAt}] : []);
    const examples=[...new Set([...(old?.examples ?? []),example].filter(Boolean))];
    if (old && index!==undefined) {
      const existing=translations[char] ?? (old.language==="Русский" ? old.meaning : "");
      translations[char]=cleanTranslation([existing,meaning].filter(Boolean).join(", "));
      cards[index]={...old,...updated,associations,examples};
    } else {
      indexByWord.set(char,cards.length);
      cards.push({id:`hanzi:${char}`,char,pinyin,meaning,language:"Русский",parts:isCatalogCharacter(char) ? characters[char].parts : [],
        savedAt,associations,examples,imported:true});
    }
    const bank=result.exampleBanks?.[char];
    if (example && bank?.selected && !selectedExampleTexts(result,char).includes(example)) {
      result={...result,exampleBanks:{...result.exampleBanks,[char]:{...bank,selected:[...bank.selected,example]}}};
    }
    const stored=example && exampleFor(result,char,example);
    if (example && exampleTranslation && stored && !stored.translation && !stored.translationRemoved) {
      const active=exampleFor(result,char)?.text ?? old?.examples?.[0];
      result=writeExample(result,char,{id:crypto.randomUUID(),text:example,translation:exampleTranslation},{activate:!active,user:true});
    }
  }
  return {...result,cards,translations};
}
