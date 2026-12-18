import {describe,expect,it,vi} from "vitest";
import {AIService} from "../lib/ai-service";
import {defaultDialogueTopics,importDialogueTopics} from "../lib/dialogue-topics";
import {activateDialogue,begin,dialogueVocabulary,initialStore,makeRequest,pauseDialogue,randomUnseen,setDialogueTopic} from "../lib/session";
import {emptyCardSets,saveSet,updateMembership} from "../lib/card-sets";

describe("dialogue controls",()=>{
  it("keeps stable topics, drops duplicate imports and reserves Random",()=>{
    expect(importDialogueTopics(" Everyday Life \n Space Travel \nspace travel\n\n Random\n Случайная\n AI ",defaultDialogueTopics))
      .toEqual(["Space Travel","AI"]);
  });

  it("keeps independent drafts and counts active time only",()=>{
    const store=initialStore(false);
    const started=begin(store,store.settings,[],{topic:"Traveling",question:"Where?",examples:[]});
    const session=activateDialogue({...started.session!,topicId:"travel"},1000);
    const paused=pauseDialogue(session,2500);
    const first=setDialogueTopic({...started,session:paused,draft:"My draft"},"work","English","Work");
    expect(first.session).toBeNull();
    const another=begin(first,store.settings,[],{topic:"Work",question:"What work?",examples:[]});
    const returned=setDialogueTopic({...another,session:{...another.session!,topicId:"work"}},"travel","English","Traveling");
    expect(returned.session).toMatchObject({topic:"Traveling",elapsedMs:1500,activeSince:undefined});
    expect(returned.session?.messages.map(item=>item.text)).toEqual(["Where?"]);
    expect(returned.draft).toBe("My draft");
    expect(pauseDialogue(activateDialogue(returned.session!,90000),91000).elapsedMs).toBe(2500);
  });

  it("selects the whole English dictionary for an empty selection and de-duplicates overlapping sets",()=>{
    const store=initialStore(false);
    const a=saveSet(emptyCardSets,"First","en")!;
    const b=saveSet(a,"Second","en")!;
    const ids=b.sets.map(set=>set.id);
    const first=store.vocabulary[0];
    const data=updateMembership(b,[first.id],"en",ids);
    expect(dialogueVocabulary({...store,cardSets:{...data,filters:{"en:dialogue":ids}}},"English")).toEqual([first]);
    const pool=dialogueVocabulary({...store,cardSets:{...data,filters:{"en:dialogue":[]}}},"English");
    expect(pool).toEqual(store.vocabulary);
    expect(randomUnseen(pool,2,[first.id]).map(word=>word.id)).not.toContain(first.id);
  });

  it("uses English feedback without changing the learner answer or making retries",async()=>{
    const request=makeRequest({...initialStore(false).settings,mode:"ai"},"Traveling",[],[],0,"I goed to Paris.");
    const fetcher=vi.fn(async()=>Response.json({reply:"",wordAnalysis:[],nextQuestion:"",allWordsUsed:false,
      correctedAnswer:"I went to Paris.",nativeSpeakerVersion:"Я ездил в Париж.",mistakes:[],naturalnessScore:0,examples:[]}));
    vi.stubGlobal("fetch",fetcher);
    try {
      const result=await AIService.feedback(request);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(result.correctedAnswer).toBe("I went to Paris.");
      expect(result.nativeSpeakerVersion).toBe("");
      expect(request.answer).toBe("I goed to Paris.");
    } finally {vi.unstubAllGlobals();}
  });
});
