import {curriculum,type Character} from "./hanzi";
import {activeAssociations,type HanziCard,type HanziNotebook} from "./hanzi-mnemonics";

export const hintOrder=["association","pinyin","color","strokeOrder"] as const;
export type Hint=typeof hintOrder[number];
export type HintSlot=Hint|"none";
export const hintLabels:Record<HintSlot,string>={association:"Ассоциативная подсказка",pinyin:"Пиньинь",color:"Цветовая подсказка",strokeOrder:"Порядок написания иероглифа",none:"Нет"};
export const STROKE_ERROR_MS=700;
export type ErrorLimit=number|"never";
export type TestSettings={order:HintSlot[];errorLimit:ErrorLimit;colorScope?:"all"|"current";colorContent?:"both"|"meaning"};
export const defaultTestSettings:TestSettings={order:[...hintOrder],errorLimit:4};
export type TestResult={id:string; attemptId?:string;date:string;result:"passed"|"skipped";errors:number;resets:number;hintCount:number;hints:(Hint|"reveal")[];revealed:boolean;independent:boolean;
  category?:"independent"|"assisted"|"skipped";answerViews?:number;activationOrder?:Hint[];strokeOrderViews?:{index:number;glyph:string;views:number}[];strokeOrderViewCount?:number;glyphResults?:{glyph:string;passed:boolean;errors:number}[]};

export function restoreTestSettings(value:Omit<TestSettings,"order"> & {order:readonly string[]}):TestSettings {
  const saved:readonly string[]=Array.isArray(value.order) ? value.order : hintOrder;
  const order:HintSlot[]=saved.includes("reveal")
    ? [...new Set(saved.filter((hint):hint is Hint=>hintOrder.some(slot=>slot===hint)))]
    : saved.slice(0,4).map((hint,index)=>hintOrder.some(slot=>slot===hint) && saved.indexOf(hint)===index ? hint as Hint : "none");
  if (saved.length<4 || saved.includes("reveal")) {
    while (order.length<3) order.push("none");
    if (!order.includes("strokeOrder")) order.push("strokeOrder");
  }
  while (order.length<4) order.push("none");
  return {...value,order,errorLimit:value.errorLimit==="never" || [0,1,2,3,4].includes(value.errorLimit) ? value.errorLimit : 4};
}

export function setHintSlot(order:readonly HintSlot[],index:number,value:HintSlot):HintSlot[] {
  return order.map((slot,position)=>position===index ? value : value!=="none" && slot===value ? "none" : slot);
}

export function availableHints(order:readonly HintSlot[],item:TestItem,hasAreas:boolean,hasAnimation=false):Hint[] {
  const available={association:!!item.association?.trim(),pinyin:!!item.pinyin.trim(),color:hasAreas,strokeOrder:hasAnimation};
  return [...new Set(order.filter((hint):hint is Hint=>hint!=="none" && available[hint]))];
}

export function toggleTestAnswer(state:{open:boolean;views:number}) {
  return {open:!state.open,views:state.views+Number(!state.open)};
}

export function recordTestResult(id:string,result:TestResult["result"],errors:number,resets:number,activationOrder:Hint[],answerViews:number,strokeOrderViews:NonNullable<TestResult["strokeOrderViews"]>=[]):TestResult {
  const strokeOrderViewCount=strokeOrderViews.reduce((sum,item)=>sum+item.views,0);
  const hints=activationOrder.filter(hint=>hint!=="strokeOrder" || strokeOrderViewCount>0);
  const independent=result==="passed" && hints.length===0 && answerViews===0;
  return {id,attemptId:crypto.randomUUID(),date:new Date().toISOString(),result,errors,resets,hintCount:hints.length,hints:[...hints],revealed:answerViews>0,
    independent,answerViews,activationOrder:[...activationOrder],
    ...(activationOrder.includes("strokeOrder") ? {strokeOrderViews,strokeOrderViewCount} : {}),category:result==="skipped" ? "skipped" : independent ? "independent" : "assisted"};
}
export type TestItem={id:string;sourceId?:string;text:string;pinyin:string;meaning:string;association?:string};

export function testItems(cards:HanziCard[],translations:Record<string,string>={},associationMode?:HanziNotebook["associationMode"]):TestItem[] {
  const unique=new Map(cards.map(card=>[card.id,card]));
  return [...unique.values()].map(card=>({id:card.id,text:card.char,pinyin:card.pinyin,meaning:translations[card.char] ?? card.meaning,
    association:activeAssociations(card,associationMode).map(item=>item.text).join("\n\n")}));
}
export function mistakeStep(count:number,limit:ErrorLimit) {
  const reset=limit!=="never" && count+1>=limit;
  return {count:reset ? 0 : count+1,reset};
}
export function isCatalogCharacter(text:string):text is Exclude<Character,"亻"> {
  return curriculum.some(char=>char===text);
}
