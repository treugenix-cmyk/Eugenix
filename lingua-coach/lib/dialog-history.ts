import { topicLabel, type Message, type Settings, type Word } from "./schema";
import type { Session, Store } from "./session";

export type HistoryMessage = Message & { id:string; position?:number; translations?:Record<string,string> };
export type SavedDialogue = {
  id:string;
  title:string;
  topic:Session["topic"];
  started:string;
  settings:Settings;
  words:Word[];
  messages:HistoryMessage[];
};

export function archiveDialogue(store:Store, session:Session | null):Store {
  if (!session || (session.walkthrough && !session.messages.some(message=>message.role==="learner"))) return store;
  const dialogues=store.dialogues ?? [];
  const saved=dialogues.find(dialogue=>dialogue.id===session.id);
  const old=saved?.messages ?? [];
  if (old.length===session.messages.length && old.every((message,index)=>message.text===session.messages[index].text &&
    message.role===session.messages[index].role)) return store;
  const firstLine=session.messages[0]?.text.trim().split("\n")[0];
  const title=saved && saved.title!==saved.topic && saved.title!==topicLabel(saved.topic,saved.settings.target)
    ? saved.title : topicLabel(session.topic,session.settings.target) || firstLine?.slice(0,72) || "Учебный диалог";
  const messages=session.messages.map((message,index)=>{
    const existing=old.find((item,oldIndex)=>(item.position ?? oldIndex)===index && item.role===message.role && item.text===message.text);
    const id=`${session.id}-${index}`;
    return {...message,id:existing?.id ?? (old.some(item=>item.id===id) ? crypto.randomUUID() : id),position:index,
      translations:existing?.translations,feedback:message.feedback ?? existing?.feedback};
  });
  for (const previous of old) if (!messages.some(item=>item.role===previous.role && item.text===previous.text &&
    item.position===(previous.position ?? old.indexOf(previous)))) {
    messages.push({...previous,position:previous.position ?? old.indexOf(previous),translations:previous.translations,feedback:previous.feedback});
  }
  messages.sort((left,right)=>left.position-right.position);
  const dialogue:SavedDialogue={
    id:session.id,title,topic:session.topic,started:session.started,settings:session.settings,
    words:session.targets.map(target=>target.word),messages,
  };
  return {...store,dialogues:[dialogue,...dialogues.filter(item=>item.id!==session.id)]};
}

export function updateHistoryMessage(store:Store, dialogueId:string, messageId:string, update:(message:HistoryMessage)=>HistoryMessage):Store {
  return {...store,dialogues:store.dialogues?.map(dialogue=>dialogue.id!==dialogueId ? dialogue : {
    ...dialogue,messages:dialogue.messages.map(message=>message.id===messageId ? update(message) : message),
  })};
}
