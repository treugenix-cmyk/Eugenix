import {describe,expect,it} from "vitest";
import {collectPhraseSuggestions,isStudyPhrase,phraseCacheKey} from "../lib/dictionary-suggestions";
import {defaults,topicLabel,topics} from "../lib/schema";
import {demoQuestion} from "../lib/demo";
import {makeRequest} from "../lib/session";

describe("language of study content",()=>{
  it("keeps Chinese originals, pinyin and Russian translations separate",()=>{
    const phrase={text:"看医生",translation:"Обратиться к врачу",pinyin:"kàn yīshēng"};
    expect(collectPhraseSuggestions([
      {...phrase,text:"обратиться к врачу"},
      {...phrase,text:"看护士"},
      phrase,
      phrase,
    ],"中文","医生")).toEqual({
      items:["看医生"],phraseDetails:{"看医生":{translation:phrase.translation,pinyin:phrase.pinyin}},
    });
  });

  it("filters wrong-language English output and invalidates the legacy phrase cache",()=>{
    expect(collectPhraseSuggestions([
      {text:"принять решение",translation:"",pinyin:""},
      {text:"make a decision",translation:"Принять решение",pinyin:""},
    ],"English","decision").items).toEqual(["make a decision"]);
    expect(isStudyPhrase("make a decision — принять решение","English")).toBe(false);
    expect(phraseCacheKey("English","decision")).not.toBe("decision");
    expect(phraseCacheKey("中文","decision")).not.toBe(phraseCacheKey("English","decision"));
  });

  it("labels every system topic in English without changing the saved topic or custom titles",()=>{
    for (const topic of topics) {
      expect(topicLabel(topic,"English")).not.toMatch(/\p{Script=Cyrillic}/u);
      expect(topicLabel(topic,"中文")).toBe(topic);
    }
    expect(topicLabel("Моя тема","English")).toBe("Моя тема");
    const question=demoQuestion(makeRequest(defaults,"Принятие решений",[],[],0));
    expect(question.topic).toBe("Принятие решений");
    expect(topicLabel(question.topic,"English")).toBe("Decision Making");
    expect(question.question).toContain("decision");
  });
});
