import {describe,expect,it,vi} from "vitest";
import {AIService} from "../lib/ai-service";
import {demoContinuation,demoQuestion,demoWordAnalysis} from "../lib/demo";
import {begin,initialStore,makeRequest,planConversationTurn} from "../lib/session";

describe("explicit dialogue and scoped vocabulary",()=>{
  it("starts with no session and stops a set exercise when all its words are worked",()=>{
    const store=initialStore(false);
    expect(store.session).toBeNull();
    const settings={...store.settings,words:1 as const,tasks:1};
    const words=store.vocabulary.slice(0,2);
    const topic="Повседневная жизнь";
    const started=begin(store,settings,[words[0]],demoQuestion(makeRequest(settings,topic,[words[0]],[],0)));
    started.session!.scope={setId:"test-set",ids:words.map(word=>word.id),worked:[],attempts:0,correct:0};
    const answer=(current:typeof started,text:string)=>planConversationTurn(current,text,
      demoWordAnalysis(makeRequest(settings,topic,current.session!.targets.map(target=>target.word),[],0,`I can use ${text} every day.`)));
    const next=answer(started,words[0].term);
    expect(next.session?.phase).toBe("answer");
    expect(next.session?.targets.map(target=>target.word.id)).toEqual([words[1].id]);
    const finished=answer(next,words[1].term);
    expect(finished.session?.phase).toBe("finished");
    expect(finished.session?.scope).toMatchObject({worked:words.map(word=>word.id),correct:2,attempts:2});
    expect(finished.history).toHaveLength(1);
  });

  it("uses Chinese in the demo and replaces a Russian AI question before display",async()=>{
    const settings=initialStore(false).settings;
    const topic="Повседневная жизнь";
    const chinese=makeRequest({...settings,target:"中文"},topic,[],[],0);
    expect(await AIService.question(chinese)).toMatchObject({question:"你早上通常做什么？"});
    expect(demoContinuation({...chinese,answer:"我每天跑步。"})).toMatch(/\p{Script=Han}/u);
    const fetcher=vi.fn(async()=>Response.json({question:"Что вы делаете утром?",topic,examples:[]}));
    vi.stubGlobal("fetch",fetcher);
    try {
      const result=await AIService.question(makeRequest({...settings,mode:"ai"},topic,[],[],0));
      expect(result.question).toMatch(/[A-Za-z]/);
      expect(result.question).not.toMatch(/\p{Script=Cyrillic}/u);
      const input=JSON.parse(String((fetcher.mock.calls as unknown as [string,RequestInit][])[0][1].body));
      expect(input.settings).toMatchObject({target:"English",native:"Русский"});
    } finally {vi.unstubAllGlobals();}
  });
});
