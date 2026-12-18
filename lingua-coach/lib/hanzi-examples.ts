import type {HanziNotebook} from "./hanzi-mnemonics";

export type HanziExample={id:string;text:string;translation:string;edited?:boolean;translationRemoved?:boolean};
export type ExampleBank={active?:string;selected?:string[];items:HanziExample[]};
export type ExampleWrite={activate?:boolean;user?:boolean};

export function exampleFor(notebook:HanziNotebook,word:string,text?:string):HanziExample|undefined {
  const bank=notebook.exampleBanks?.[word];
  const target=text ?? bank?.active ?? (bank?.selected ? bank.selected[0] : notebook.cards.find(card=>card.char===word)?.examples?.[0]?.trim());
  if (!target) return undefined;
  return bank?.items.find(item=>item.text===target) ?? {id:JSON.stringify([word,target]),text:target,translation:""};
}

export function writeExample(notebook:HanziNotebook,word:string,value:HanziExample,{activate=false,user=false}:ExampleWrite={}):HanziNotebook {
  const text=value.text.trim(),translation=value.translation.trim();
  if (!text || (!translation && !user)) return notebook;
  const bank=notebook.exampleBanks?.[word];
  const old=bank?.items.find(item=>item.text===text);
  const item=old?.edited && !user ? old : {id:old?.id ?? value.id,text,translation,edited:user || value.edited,translationRemoved:value.translationRemoved};
  return {...notebook,exampleBanks:{...notebook.exampleBanks,[word]:{
    active:activate ? text : bank?.active,
    selected:activate && bank?.selected ? [...new Set([...bank.selected,text])] : bank?.selected,
    items:[...(bank?.items ?? []).filter(entry=>entry.text!==text),item],
  }}};
}

export function selectedExampleTexts(notebook:HanziNotebook,word:string,legacy:string[]=[]):string[] {
  const bank=notebook.exampleBanks?.[word];
  return bank?.selected ?? [...new Set([bank?.active,...legacy].filter((text):text is string=>!!text))];
}
