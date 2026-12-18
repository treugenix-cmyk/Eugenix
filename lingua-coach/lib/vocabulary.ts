import { type DictionaryTranslation, type Word, type WordExample } from "./schema";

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

export function setWordTranslation(word:Word,translation:DictionaryTranslation|undefined):Word {
  const variants=translation?.variants.map(variant=>({...variant,text:variant.text.trim()})).filter(variant=>variant.text);
  const translationDetails=translation && variants?.length ? {...translation,variants} : undefined;
  const primary=variants?.find(variant=>variant.kind==="translation") ?? variants?.[0];
  return {...word,translation:primary?.text ?? "",translationDetails};
}

export function applyWordTranslation(words:Word[],original:Word,translation:DictionaryTranslation):Word[] {
  if (!words.includes(original)) return words;
  return words.map(word=>word===original ? setWordTranslation(word,translation) : word);
}

export function withWordExamples(word:Word,examples:WordExample[]):Word {
  const cleaned=examples.map(example=>({...example,text:example.text.trim(),translation:example.translation.trim()}));
  if (cleaned.some(({text,translation})=>!text && translation)) throw new Error("Добавьте английское предложение к переводу примера.");
  const filled=cleaned.filter(({text})=>text);
  return {...word,example:filled[0]?.text ?? "",examples:filled.length ? filled : undefined};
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
