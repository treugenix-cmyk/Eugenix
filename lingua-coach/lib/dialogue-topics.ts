import {topicLabel,topics} from "./schema";

export const RANDOM_TOPIC="Случайная";
export type DialogueTopic={id:string;title:string;original?:string};
export const defaultDialogueTopics:DialogueTopic[]=topics.map(id=>({id,title:topicLabel(id,"English"),original:id}));
export const topicTitle=(topic:DialogueTopic,target:string)=>topic.original===topic.id && topic.title===topicLabel(topic.id,"English") ? topicLabel(topic.id,target) : topic.title;
const topicKey=(title:string)=>title.normalize("NFKC").trim().replace(/\s+/gu," ").toLowerCase();
export function importDialogueTopics(text:string,existing:DialogueTopic[]) {
  const keys=new Set([...existing.map(item=>topicKey(item.title)),"random",topicKey(RANDOM_TOPIC)]);
  return text.split(/\r\n|\n|\r|\u2028|\u2029/u).flatMap(line=>{
    const title=line.trim();
    const key=topicKey(title);
    if (!key || title.length>120 || keys.has(key)) return [];
    keys.add(key);
    return [title];
  });
}
