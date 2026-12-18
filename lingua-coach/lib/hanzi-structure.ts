import {characters,gloss,type Character,type StrokeData} from "./hanzi";
import componentGlosses from "./hanzi-component-glosses.json";

export type Structure=[ids:string,matches:(number[]|null)[],fingerprint:number,radical?:string];
export type Region={id:string;symbol:string;meaning:string;color:string;textColor?:string;darkTextColor?:string;x:number;y:number;width:number;height:number;strokes:number[]};
const labels:Record<string,string>={
  人:"человек",亻:"человек",木:"дерево",日:"солнце",月:"луна",口:"рот",女:"женщина",子:"ребёнок",
  水:"вода",氵:"вода",火:"огонь",灬:"огонь",手:"рука",扌:"рука",山:"гора",
  几:"столик",讠:"речь",言:"речь",十:"десять",自:"сам",心:"сердце",忄:"сердце","⺮":"бамбук",
  竹:"бамбук",具:"предмет",曰:"говорить",乚:"крюк","⺼":"плоть",亠:"крышка",凶:"несчастье",
  并:"соединять",瓦:"черепица",田:"поле",力:"сила",宀:"крыша",目:"глаз",土:"земля",金:"металл",
  钅:"металл",艹:"трава, растение",衣:"одежда",衤:"одежда",门:"ворота",囗:"ограда",辶:"движение",
  糸:"нить",纟:"нить",石:"камень",米:"рис",马:"лошадь",虫:"насекомое",耳:"ухо",王:"царь",
  刀:"нож",刂:"нож",牛:"бык",牜:"бык",犬:"собака",犭:"собака",羊:"овца",鱼:"рыба",烏:"ворона",
  鸟:"птица",鳥:"птица",貝:"раковина",贝:"раковина",足:"нога",舟:"лодка",車:"колесница",车:"повозка",
  飠:"пища",饣:"пища",食:"пища",雨:"дождь",風:"ветер",风:"ветер",歹:"останки",骨:"кость",
  穴:"пещера",广:"навес",厂:"утёс",疒:"болезнь",冫:"лёд",冖:"покрытие",冂:"внешняя граница",
  凵:"открытая ёмкость",匚:"ящик",勹:"обёртка",己:"сам",弓:"лук",弋:"стрела на привязи",矢:"стрела",
  工:"работа",士:"учёный",大:"большой",小:"малый",禾:"злак",又:"правая рука",寸:"цунь",
  攵:"удар рукой",攴:"постукивание",殳:"дубина",欠:"зевать",止:"останавливаться",正:"правильный",
  阜:"холм",邑:"поселение",彡:"три косые черты",彳:"шаг",行:"идти",巾:"платок",皿:"сосуд",
  見:"видеть",见:"видеть",頁:"голова",页:"голова",文:"письмена",字:"письменный знак",白:"белый",
  黑:"чёрный",赤:"красный",青:"сине-зелёный",黄:"жёлтый",毛:"шерсть",皮:"кожа",牙:"клык",
  里:"селение",門:"ворота",隹:"короткохвостая птица",羽:"перья",巛:"поток",川:"река",
  一:"один",二:"два",三:"три",八:"восемь",丿:"откидная черта",亅:"вертикальный крюк",
  丨:"вертикальная черта",丶:"точка",乛:"горизонтальный крюк",厶:"личный",卩:"печать",
  龙:"дракон",龍:"дракон",龟:"черепаха",首:"голова",鼻:"нос",舌:"язык",辛:"горький",
  豆:"ритуальный сосуд",豕:"свинья",立:"стоять",生:"рождаться",夕:"вечер",早:"ранний",
  亡:"утрата",古:"древний",至:"достигать",分:"делить",包:"заворачивать",中:"середина",良:"хороший",
};
// Radicals intentionally taught as a unit, even where IDS describes their internal strokes.
const atomic=new Set([..."人木日月山水火口女子矢艹",...Object.keys(keys)]);
export function componentCount(glyph:string,structure:Structure|undefined):number|undefined {
  if (atomic.has(glyph)) return 1;
  const parsed=structure && parseComponents(structure[0]);
  return parsed && !parsed.unknown && parsed.parts.length ? parsed.parts.length : undefined;
}

export type Component={id:string;symbol:string;meaning:string;color:string};
export type StructuralData={status:"complete"|"partial"|"unavailable";parts:Component[];areas:Region[]};
const unavailable:StructuralData={status:"unavailable",parts:[],areas:[]};

import keys from "./kangxi.json";
export function componentMeaning(symbol:string) {
  return labels[symbol] ?? (Object.hasOwn(characters,symbol) ? gloss(symbol as Character,"Русский") : undefined)
    ?? (componentGlosses as Record<string,string>)[symbol] ?? (keys as Record<string,string>)[symbol] ?? "";
}
const arity:Record<string,number>={"⿰":2,"⿱":2,"⿲":3,"⿳":3,"⿴":2,"⿵":2,"⿶":2,"⿷":2,"⿸":2,"⿹":2,"⿺":2,"⿻":2,"⿼":2,"⿽":2,"⿾":1,"⿿":1,"㇯":2};
function parseComponents(ids:string) {
  const tokens=ids.match(/&[^;]+;|./gu) ?? [];
  const parts:{id:string;symbol:string;meaning:string}[]=[];
  let cursor=0, valid=true, unknown=false;
  function read(path:number[]) {
    const token=tokens[cursor++];
    if (!token) {valid=false;return;}
    if (arity[token]) {
      for (let i=0;i<arity[token];i++) read([...path,i]);
    } else if (/^[\p{Script=Han}\u2e80-\u2eff\u31c0-\u31ef]$/u.test(token)) {
      parts.push({id:path.join(".") || "root",symbol:token,meaning:componentMeaning(token)});
    } else if (token==="？" || token==="?" || token.startsWith("&")) unknown=true;
    else valid=false;
  }
  read([]);
  return valid && cursor===tokens.length ? {parts,unknown} : undefined;
}

export function components(ids:string) {
  return parseComponents(ids)?.parts ?? [];
}

function fingerprint(data:StrokeData) {
  let hash=2166136261;
  for (const char of JSON.stringify(data.medians)) hash=Math.imul(hash^char.charCodeAt(0),16777619);
  return hash>>>0;
}

function extrema(points:number[]) {
  const [a,b,c,d]=points;
  const values=[a,points.at(-1)!];
  let roots:number[]=[];
  if (points.length===3 && a-2*b+c!==0) roots=[(a-b)/(a-2*b+c)];
  if (points.length===4) {
    const p=-a+3*b-3*c+d,q=2*(a-2*b+c),r=b-a;
    const discriminant=q*q-4*p*r;
    if (p===0 && q!==0) roots=[-r/q];
    if (p!==0 && discriminant>=0) roots=[(-q-Math.sqrt(discriminant))/(2*p),(-q+Math.sqrt(discriminant))/(2*p)];
  }
  for (const t of roots) if (t>0 && t<1) {
    const u=1-t;
    values.push(points.length===3 ? u*u*a+2*u*t*b+t*t*c : u*u*u*a+3*u*u*t*b+3*u*t*t*c+t*t*t*d);
  }
  return values;
}

function contour(path:string) {
  const tokens=path.match(/[A-Za-z]|-?(?:\d+(?:\.\d+)?|\.\d+)/g) ?? [];
  const xs:number[]=[],ys:number[]=[];
  let x=0,y=0;
  for (let i=0;i<tokens.length;) {
    const command=tokens[i++];
    if (command==="Z") continue;
    const count=({M:1,L:1,Q:2,C:3} as Record<string,number>)[command];
    if (!count || i+count*2>tokens.length) return;
    const xx=[x],yy=[y];
    for (let point=0;point<count;point++) {xx.push(Number(tokens[i++]));yy.push(Number(tokens[i++]));}
    if (![...xx,...yy].every(Number.isFinite)) return;
    x=xx.at(-1)!;y=yy.at(-1)!;
    xs.push(...(command==="M" ? [x] : extrema(xx)));
    ys.push(...(command==="M" ? [y] : extrema(yy)));
  }
  if (xs.length) return {xs,ys:ys.map(y=>900-y)};
}

const structureCache=new WeakMap<StrokeData,{glyph:string;source?:Structure;value:StructuralData}>();
export function resolveStructure(glyph:string,structure:Structure|undefined,data:StrokeData):StructuralData {
  const cached=structureCache.get(data);
  if (cached?.glyph===glyph && cached.source===structure) return cached.value;
  const value=buildStructure(glyph,structure,data);
  structureCache.set(data,{glyph,source:structure,value});
  return value;
}

function buildStructure(glyph:string,structure:Structure|undefined,data:StrokeData):StructuralData {
  if (data.hde) {
    const dark=new Map(data.hde.dark.map(group=>[group.key,group.textColor]));
    const areas=data.hde.light.flatMap(group=>{
      const outlines=group.strokes.flatMap(index=>contour(data.strokes[index]) ?? []);
      if (!outlines.length) return [];
      const xs=outlines.flatMap(outline=>outline.xs),ys=outlines.flatMap(outline=>outline.ys);
      const x=Math.max(0,Math.min(...xs)),y=Math.max(0,Math.min(...ys));
      const width=Math.min(1024,Math.max(...xs))-x,height=Math.min(1024,Math.max(...ys))-y;
      if (width<=0 || height<=0) return [];
      return [{id:group.key,symbol:group.component,meaning:group.label || componentMeaning(group.component),color:group.baseColor,
        textColor:group.textColor,darkTextColor:dark.get(group.key),x:x/1024,y:y/1024,width:width/1024,height:height/1024,strokes:group.strokes}];
    });
    return {status:!areas.length ? "unavailable" : areas.length===data.hde.light.length ? "complete" : "partial",parts:areas,areas};
  }
  const isAtomic=atomic.has(glyph) || structure?.[0]===glyph;
  if (structure && structure[2]!==fingerprint(data)) return unavailable;
  if (!isAtomic && !structure) return unavailable;
  const parsed=isAtomic ? {parts:[{id:"root",symbol:glyph,meaning:componentMeaning(glyph)}],unknown:false}
    : parseComponents(structure![0]);
  if (!parsed?.parts.length) return unavailable;
  const offset=(glyph.codePointAt(0) ?? 0)*37 % 360;
  const parts=parsed.parts.map((part,index)=>({...part,color:`hsl(${((offset+index*137.507764)%360).toFixed(4)} 65% 73%)`}));
  const byPath=new Map(parts.map(part=>[part.id,part]));
  const assignments=data.strokes.map((_,index)=>{
    const match=structure?.[1][index];
    return isAtomic ? "root" : match ? byPath.get(match.join(".") || "root")?.id : undefined;
  });

  // Hanzi Writer supplies the stroke indices of the dictionary radical.
  // Recover missing assignments only when the exact radical occurs once
  // and none of its indices contradict the explicit IDS mappings.
  const radical=structure?.[3], radicalStrokes=data.radStrokes;
  const radicalParts=parts.filter(part=>part.symbol===radical);
  if (!isAtomic && radicalParts.length===1 && radicalStrokes?.length) {
    const id=radicalParts[0].id;
    if (radicalStrokes.every(index=>Number.isInteger(index) && index>=0 && index<assignments.length &&
      (assignments[index]===undefined || assignments[index]===id)) &&
      assignments.every((assignment,index)=>assignment!==id || radicalStrokes.includes(index))) {
      for (const index of radicalStrokes) assignments[index]=id;
    }
  }

  const groups=new Map<string,{strokes:number[];xs:number[];ys:number[]}>();
  for (const [index,id] of assignments.entries()) {
    if (!id) continue;
    const outline=contour(data.strokes[index]);
    if (!outline) continue;
    const group=groups.get(id) ?? {strokes:[],xs:[],ys:[]};
    group.strokes.push(index);
    group.xs.push(...outline.xs);group.ys.push(...outline.ys);
    groups.set(id,group);
  }
  const areas=parts.flatMap(part=>{
    const group=groups.get(part.id);
    if (!group) return [];
    const {strokes,xs,ys}=group;
    const x=Math.max(0,Math.min(...xs)),y=Math.max(0,Math.min(...ys));
    const width=Math.min(1024,Math.max(...xs))-x,height=Math.min(1024,Math.max(...ys))-y;
    if (width<=0 || height<=0) return [];
    return [{...part,strokes,x:x/1024,y:y/1024,width:width/1024,height:height/1024}];
  });
  const complete=!parsed.unknown && areas.length===parts.length &&
    areas.reduce((total,area)=>total+area.strokes.length,0)===data.strokes.length;
  return {status:complete ? "complete" : "partial",parts:parts.filter(part=>areas.some(area=>area.id===part.id)),areas};
}
