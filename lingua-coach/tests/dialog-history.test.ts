import { describe, expect, it } from "vitest";
import { archiveDialogue, updateHistoryMessage } from "../lib/dialog-history";
import { begin, initialStore } from "../lib/session";

describe("dialogue archive",()=>{
  it("omits the untouched tutorial and archives the first actual reply",()=>{
    const store=initialStore();
    expect(archiveDialogue(store,store.session)).toBe(store);
    const session={...store.session!,messages:[...store.session!.messages,{role:"learner" as const,text:"My first answer"}]};
    const saved=archiveDialogue(store,session);
    expect(saved.dialogues?.[0].messages.map(message=>message.role)).toEqual(["tutor","learner"]);
    expect(saved.dialogues?.[0].messages[1].id).toBe(session.id+"-1");
  });

  it("retains previous dialogues and cached translations while appending replies",()=>{
    const store=initialStore();
    const first={...store.session!,walkthrough:false};
    const saved=archiveDialogue(store,first);
    const messageId=saved.dialogues![0].messages[0].id;
    const translated=updateHistoryMessage(saved,first.id,messageId,message=>({...message,translations:{ru:"Перевод"}}));
    const extended={...first,messages:[...first.messages,{role:"learner" as const,text:"A new answer"}]};
    const archived=archiveDialogue(translated,extended);
    expect(archived.dialogues![0].messages[0]).toMatchObject({id:messageId,translations:{ru:"Перевод"}});
    const another=begin(archived,first.settings,first.targets.map(target=>target.word),{
      topic:first.topic,question:"A different conversation",examples:[],
    });
    const both=archiveDialogue(another,another.session);
    expect(both.dialogues?.map(item=>item.id)).toEqual([another.session?.id,first.id]);
    expect(both.history).toBe(store.history);
    expect(both.dialogues?.[1].messages).toHaveLength(2);
  });
});
