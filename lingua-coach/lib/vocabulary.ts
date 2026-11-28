import { type Settings, type Word } from "./schema";

const entries = [
 ["challenge","сложная задача, вызов","Starting a new career can be a challenge."],
 ["overcome","преодолевать","She overcame her fear of public speaking."],
 ["eventually","в конечном итоге","We eventually found a solution."],
 ["confidence","уверенность","Practice gave me more confidence."],
 ["improve","улучшать","Regular reading can improve your writing."],
 ["opportunity","возможность","The exchange gave me an opportunity to travel."],
 ["encounter","сталкиваться","You may encounter unexpected problems."],
 ["take into account","принимать во внимание","We took everyone's needs into account."],
 ["come up with","придумать","They came up with a simple solution."],
 ["adapt","адаптироваться","It takes time to adapt to a new culture."],
 ["achieve","достигать","We achieved our goal together."],
 ["approach","подход","We tried a different approach this time."],
 ["effort","усилие","Learning a language takes consistent effort."],
 ["benefit","польза","There is a real benefit to learning in a group."],
 ["consider","рассматривать","We considered several alternatives."],
 ["develop","развивать","She developed a new skill at work."],
 ["maintain","поддерживать","It's hard to maintain a routine while traveling."],
 ["experience","опыт","Living abroad was an unforgettable experience."],
 ["make a decision","принять решение","I made a decision after talking to my family."],
 ["figure out","разобраться","We figured out how to repair the laptop."],
 ["keep in mind","иметь в виду","Keep the deadline in mind when planning."],
 ["deal with","справляться с","He dealt with the problem calmly."],
 ["point of view","точка зрения","I understand your point of view."],
 ["take a break","сделать перерыв","Let's take a break before we continue."],
 ["rely on","полагаться на","I rely on my team for honest feedback."],
 ["set a goal","поставить цель","She set a goal to read more books."],
 ["manage","справляться, управлять","He managed to finish the project on time."],
 ["realize","осознавать","I realized how much I enjoyed teaching."],
 ["make progress","добиваться прогресса","They're making progress every week."],
 ["look forward to","с нетерпением ждать","I'm looking forward to our next meeting."],
];
export const seedWords: Word[] = entries.map(([term,translation,example], index) => ({id:`seed-${index}`,term,translation,example,language:"English"}));
export type WordStats = {shown:number; success:number; failed:number; lastUsed:string | null};
export const emptyStats: WordStats = {shown:0,success:0,failed:0,lastUsed:null};
export const normalize = (text: string) => text.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();

function readCSV(text: string, separator: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && quoted && text[i+1] === '"') { value += '"'; i++; }
    else if (char === '"' && (quoted || !value.trim())) quoted = !quoted;
    else if (char === separator && !quoted) { row.push(value.trim()); value = ""; }
    else if (char === "\n" && !quoted) { rows.push([...row,value.trim()]); row = []; value = ""; }
    else value += char;
  }
  rows.push([...row,value.trim()]);
  return rows;
}

export function parseImport(input: string, existing: Word[], language: Settings["target"], csv = false) {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const firstLine = text.split("\n").find(line => line.trim()) ?? "";
  const unquoted = firstLine.replace(/"(?:[^"]|"")*"/g, "");
  const delimiter = unquoted.includes("\t") ? "\t" : unquoted.includes(";") ? ";" : ",";
  const rows = csv || delimiter === "\t" ? readCSV(text, delimiter) : text.split("\n").map(line => line.split(/\s*[—–]\s*|\s+-\s+/, 2));
  const seen = new Set(existing.filter(word => word.language === language).map(word => normalize(word.term)));
  const imported: Word[] = [];
  for (const [index, [rawTerm, translation = "", example = ""]] of rows.entries()) {
    const term = rawTerm.trim().replace(/\s+/g, " ");
    const key = normalize(term);
    if (!key || seen.has(key) || term.length > 120) continue;
    if (index === 0 && /^(word|term|слово|выражение)$/i.test(key) && /^(translation|перевод)$/i.test(translation)) continue;
    seen.add(key);
    imported.push({id:crypto.randomUUID(),term,translation:translation.slice(0,240),example:example.slice(0,600),language});
  }
  return imported;
}

export function chooseWords(words: Word[], stats: Record<string, WordStats>, count: number, recent: string[], random = Math.random) {
  const lastPosition = new Map(recent.map((id,index) => [id,index]));
  return words.map(word => {
    const record = stats[word.id] ?? emptyStats;
    return {word, position:lastPosition.get(word.id) ?? -1, priority:(record.failed + 1) / (record.success + record.failed + 2) - Math.log1p(record.shown)*0.12 + random()*0.18};
  }).sort((a,b) => (a.position === -1 || b.position === -1 ? a.position - b.position : 0)
    || (a.position !== -1 && b.position !== -1 ? a.position - b.position : 0)
    || b.priority - a.priority).slice(0,count).map(item => item.word);
}
