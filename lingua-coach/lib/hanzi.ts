import { languages } from "./schema";

export type Point = [number,number];
export type StrokeData = {strokes:string[];medians:Point[][];radStrokes?:number[];hde?:{light:import("./hde").HdeGroup[];dark:import("./hde").HdeGroup[]}};
export type StrokeError = "count"|"order"|"direction"|"shape";
export type HanziLesson = {index:number;stage:"study"|"guided"|"memory";completed?:number[]};
export type HanziProgress = Record<string,{attempts:number; successes:number; guidedSuccesses?:number; memorySuccesses?:number; errors:Partial<Record<StrokeError,number>>; last:string; status:"learning"|"practiced"|"mastered"}>;

// Glosses follow the application's language order; components are graphic decompositions.
export const characters = {
  人:{pinyin:"rén",gloss:["person","человек","persona","personne","Mensch","persona","pessoa","人","人","사람","شخص"],parts:[]},
  木:{pinyin:"mù",gloss:["tree","дерево","árbol","arbre","Baum","albero","árvore","木","树木","나무","شجرة"],parts:[]},
  日:{pinyin:"rì",gloss:["sun","солнце","sol","soleil","Sonne","sole","sol","太陽","太阳","해","شمس"],parts:[]},
  月:{pinyin:"yuè",gloss:["moon","луна","luna","lune","Mond","luna","lua","月","月亮","달","قمر"],parts:[]},
  口:{pinyin:"kǒu",gloss:["mouth","рот","boca","bouche","Mund","bocca","boca","口","嘴","입","فم"],parts:[]},
  山:{pinyin:"shān",gloss:["mountain","гора","montaña","montagne","Berg","montagna","montanha","山","山","산","جبل"],parts:[]},
  水:{pinyin:"shuǐ",gloss:["water","вода","agua","eau","Wasser","acqua","água","水","水","물","ماء"],parts:[]},
  火:{pinyin:"huǒ",gloss:["fire","огонь","fuego","feu","Feuer","fuoco","fogo","火","火","불","نار"],parts:[]},
  林:{pinyin:"lín",gloss:["grove","роща","arboleda","bosquet","Hain","boschetto","bosque","林","树林","작은 숲","أيكة"],parts:["木","木"]},
  休:{pinyin:"xiū",gloss:["to rest","отдыхать","descansar","se reposer","sich ausruhen","riposare","descansar","休む","休息","쉬다","يستريح"],parts:["亻","木"]},
  明:{pinyin:"míng",gloss:["bright","светлый","luminoso","lumineux","hell","luminoso","luminoso","明るい","明亮","밝다","مشرق"],parts:["日","月"]},
  森:{pinyin:"sēn",gloss:["forest","лес","bosque","forêt","Wald","foresta","floresta","森","森林","숲","غابة"],parts:["木","木","木"]},
  亻:{pinyin:"",gloss:["person component","компонент «человек»","componente persona","composant personne","Personenkomponente","componente persona","componente pessoa","にんべん","单人旁","사람 인 변","مكوّن الإنسان"],parts:[],base:"人"},
  女:{pinyin:"nǚ",gloss:["woman","женщина","mujer","femme","Frau","donna","mulher","おんな","成年女性","여자","امرأة"],parts:[]},
  子:{pinyin:"zǐ",gloss:["child","ребёнок","niño","enfant","Kind","bambino","criança","こども","儿童","아이","طفل"],parts:[]},
  好:{pinyin:"hǎo",gloss:["good","хороший","bueno","bon","gut","buono","bom","よい","优良","좋다","جيد"],parts:["女","子"]},
  从:{pinyin:"cóng",gloss:["to follow","следовать","seguir","suivre","folgen","seguire","seguir","従う","跟随","따르다","يتبع"],parts:["人","人"]},
} as const;
export type Character = keyof typeof characters;
export type LessonCharacter = Exclude<Character,"亻">;
export const curriculum = (Object.keys(characters) as Character[]).filter(char=>char!=="亻");
export const hanziCategories = {
  single:curriculum.filter(char=>characters[char].parts.length===0),
  double:curriculum.filter(char=>characters[char].parts.length===2),
};
export type HanziCategory=keyof typeof hanziCategories;
export const gloss = (char:Character,native:typeof languages[number])=>characters[char].gloss[languages.indexOf(native)];

// Preserve the meaning cue without revealing the target glyph in memory practice.
const memoryCues:Partial<Record<Character,Partial<Record<typeof languages[number],string>>>> = {
  人:{日本語:"ひと",中文:"个体"},
  木:{日本語:"き",中文:"树"},
  日:{日本語:"たいよう"},
  月:{日本語:"つき"},
  口:{日本語:"くち"},
  山:{日本語:"やま",中文:"高地"},
  水:{日本語:"みず",中文:"可饮用的透明液体"},
  火:{日本語:"ひ",中文:"燃烧现象"},
  林:{日本語:"はやし",中文:"成片的树"},
  明:{日本語:"あかるい",中文:"光线充足"},
  森:{日本語:"もり",中文:"大片树林"},
};
export const memoryGloss=(char:Character,native:typeof languages[number])=>memoryCues[char]?.[native] ?? gloss(char,native);

const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function sample(path:Point[], steps=24):Point[] {
  if (path.length<2) return Array.from({length:steps},()=>path[0] ?? [0,0]);
  const lengths=[0];
  for (let i=1;i<path.length;i++) lengths.push(lengths[i-1]+distance(path[i-1],path[i]));
  let segment=1;
  return Array.from({length:steps},(_,index)=>{
    const at=lengths.at(-1)!*index/(steps-1);
    while (segment<lengths.length-1 && lengths[segment]<at) segment++;
    const a=path[segment-1],b=path[segment];
    const t=(at-lengths[segment-1])/(lengths[segment]-lengths[segment-1] || 1);
    return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  });
}

const score=(a:Point[],b:Point[])=>a.reduce((sum,point,i)=>sum+distance(point,b[i]),0)/a.length;
export function checkStroke(path:Point[], medians:Point[][], index:number):StrokeError|undefined {
  if (!medians[index]) return "count";
  const drawn=sample(path);
  if (drawn.length<2 || drawn.reduce((sum,p,i)=>sum+(i ? distance(p,drawn[i-1]) : 0),0)<20) return "shape";
  const models=medians.map(median=>sample(median));
  const expected=models[index];
  const direct=score(drawn,expected);
  const reverse=score(drawn,[...expected].reverse());
  if (reverse<130 && reverse+30<direct) return "direction";
  if (models.some((model,i)=>i!==index && score(drawn,model)<110 && score(drawn,model)+45<direct)) return "order";
  if (direct>130 || distance(drawn[0],expected[0])>220 || distance(drawn.at(-1)!,expected.at(-1)!)>220) return "shape";
}

export function nextCharacter(progress:HanziProgress,current:LessonCharacter):LessonCharacter {
  const index=curriculum.indexOf(current);
  const unseen=[...curriculum.slice(index+1),...curriculum.slice(0,index)].find(char=>!progress[char]);
  if (unseen) return unseen;
  const priority=(char:LessonCharacter)=>{
    const item=progress[char];
    if (!item) return 0;
    const days=(Date.now()-Date.parse(item.last))/86_400_000;
    return (1-item.successes/item.attempts)*3 + (item.status==="mastered" ? 0 : 2) + Math.min(30,days)*.25;
  };
  return curriculum.filter(char=>char!==current).sort((a,b)=>priority(b)-priority(a))[0];
}
