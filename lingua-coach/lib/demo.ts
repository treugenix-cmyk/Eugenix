import { topicLabel, topics, type Evaluation, type Question, type TutorRequest } from "./schema";
import { normalize } from "./vocabulary";

const verbForms: Record<string,string> = {
  overcome:"overcome|overcame|overcoming|overcomes", take:"take|takes|took|taken|taking",
  come:"come|comes|came|coming", make:"make|makes|made|making", keep:"keep|keeps|kept|keeping",
  deal:"deal|deals|dealt|dealing", set:"set|sets|setting", look:"look|looks|looked|looking",
};
const escape = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");

export function matchWord(term: string, answer: string, english = true) {
  const tokens = normalize(term).split(" ");
  if (!tokens[0]) return null;
  const base = tokens[0];
  const forms = verbForms[base] ?? [
    escape(base), escape(base) + "s", escape(base) + "es",
    escape(base.replace(/e$/,"")) + "(?:ed|ing)",
    ...(/[^aeiou]y$/.test(base) ? [escape(base.slice(0,-1)) + "(?:ies|ied)"] : []),
    ...(/^[a-z]*[^aeiou][aeiou][bdgmnprt]$/.test(base) ? [escape(base + base.at(-1)) + "(?:ed|ing)"] : []),
  ].join("|");
  const tail = tokens.slice(1).map(escape).join("\\s+");
  const direct = `(?:${forms})${tail ? "\\s+" + tail : ""}`;
  const gap = "(?:\\s+[\\p{L}’'-]+){1,8}";
  const alternatives: Record<string,string> = {
    "take into account":`(?:${forms})${gap}\\s+into\\s+account`,
    "keep in mind":`(?:${forms})${gap}\\s+in\\s+mind`,
  };
  const key = normalize(term);
  const pattern = english ? [direct, alternatives[key]].filter(Boolean).join("|") : tokens.map(escape).join("\\s+");
  return answer.normalize("NFKC").match(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${pattern})(?![\\p{L}\\p{M}\\p{N}])`, "iu"))?.[0] ?? null;
}

const prompts = [
  "Tell me about a difficult situation in your life. How did you deal with it, and what was the final outcome?",
  "Think of a trip that didn’t go quite as planned. What happened, and what did you learn?",
  "What experience at work or school taught you something about your strengths?",
  "Which technology has changed an everyday habit for you? How did you adapt?",
  "Tell me about a skill you learned outside the classroom. What helped you make progress?",
  "When something feels difficult at first, what helps you stay motivated?",
  "Can you describe a time when a friend helped you see things differently?",
  "If you were starting a small business, what would you focus on first and why?",
  "What custom or tradition has made a strong impression on you?",
  "What small change has made your daily routine better?",
  "What would you like your life to look like in five years? What could help you get there?",
  "What scientific discovery do you think will matter most in the next decade?",
  "Tell me about a decision that was harder than you expected. What influenced your choice?",
  "What change would make life better in your community, and how could people make it happen?",
];

const chinesePrompts=[
  "请分享一次对你有影响的经历。","你最想去哪里旅行？为什么？","你理想的工作是什么？","科技怎样改变你的生活？",
  "你觉得什么样的学习方法最有效？","压力大的时候，你会怎么做？","你认为什么对友谊最重要？","如果你创业，你会做什么？",
  "你最喜欢哪一种文化传统？","你早上通常做什么？","五年后你希望过怎样的生活？","你认为哪项科学发现最重要？",
  "请说说你做过的一个困难的决定。","你希望自己的社区有哪些改变？",
];
const generalPrompts={
  Русский:"Что вы думаете об этой теме и почему?", Español:"¿Qué opinas sobre este tema y por qué?",
  Français:"Que pensez-vous de ce sujet et pourquoi ?", Deutsch:"Was denken Sie über dieses Thema und warum?",
  Italiano:"Che cosa pensi di questo argomento e perché?", Português:"O que você pensa sobre este assunto e por quê?",
  日本語:"この話題についてどう思いますか。理由も教えてください。", 한국어:"이 주제에 대해 어떻게 생각하나요? 이유도 말해 주세요.",
  العربية:"ما رأيك في هذا الموضوع، ولماذا؟",
};

export function conversationalLanguage(text:string,target:TutorRequest["settings"]["target"]) {
  const letters=text.match(/\p{L}/gu) ?? [];
  if (!letters.length || (target!=="Русский" && /\p{Script=Cyrillic}/u.test(text))) return false;
  const scripts={English:/\p{Script=Latin}/u,Русский:/\p{Script=Cyrillic}/u,中文:/\p{Script=Han}/u,
    日本語:/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,한국어:/\p{Script=Hangul}/u,العربية:/\p{Script=Arabic}/u};
  const pattern=scripts[target as keyof typeof scripts] ?? scripts.English;
  return letters.filter(letter=>pattern.test(letter)).length/letters.length>=0.7;
}

export function demoQuestion(request: TutorRequest): Question {
  const terms = request.words.map(word => word.term).join("|");
  const followup=request.turn>0 && request.history.length>0;
  const prior = request.history.some(message => message.role === "learner");
  const index=topics.findIndex(topic=>topic===request.topic || topicLabel(topic,request.settings.target)===request.topic);
  const target=request.settings.target;
  let question = prompts[index] ?? `What interests you most about “${request.topic}”?`;
  if (target!=="English") {
    question=target==="中文" ? (chinesePrompts[index] ?? "你对这个话题最感兴趣的是什么？") : generalPrompts[target];
    return {question,topic:request.topic,examples:[]};
  }
  if (request.resume || (followup && !prior)) {
    const prompts=["What personal example best illustrates your view on this topic?",
      "How has your perspective on this topic changed over time?",
      "What would you tell someone who is new to this topic?"];
    question=prompts.find(prompt=>!request.history.slice(-4).some(message=>message.text===prompt)) ?? prompts[0];
    if (request.resume) return {question,topic:request.topic,examples:[]};
  }
  if (terms === "confidence|improve|opportunity" && prior) question = "How has speaking English created new opportunities for you?";
  else if (prior) question = request.turn % 2
    ? "Thinking about what you just shared, what would you do differently in a similar situation?"
    : `How does your experience relate to this question? ${question}`;
  return {question,topic:request.topic,examples:request.words.filter(word => word.example).map(word => ({word:word.term,example:word.example}))};
}

const followUps: Record<string, string> = {
  challenge:"What was the most difficult part, and what made it so demanding?",
  overcome:"What obstacle did you face, and how did you get past it?",
  confidence:"How did that experience change how sure you felt about your abilities?",
  improve:"How did you get better at it, and what would you still like to work on?",
  opportunity:"What new possibilities did that experience open up for you?",
  encounter:"What unexpected problem did you run into, and how did you handle it?",
  "take into account":"Which factors did you consider before choosing what to do?",
  "come up with":"What solution did you think of when the first idea didn’t work?",
};
const generalFollowUps = [
  "What happened after that, and what affected the outcome?",
  "How would you handle a similar situation next time?",
  "What would you tell a friend who was going through the same thing?",
];

export function demoWordAnalysis(request: TutorRequest): Evaluation["wordAnalysis"] {
  const answer = request.answer ?? "";
  const english = request.settings.target === "English";
  const tokens = answer.match(/[\p{L}\p{M}]+/gu) ?? [];
  const unspaced=request.settings.target==="中文" || request.settings.target==="日本語";
  const match=(term:string,text:string)=>unspaced
    ? text.normalize("NFKC").match(new RegExp(escape(term.normalize("NFKC")),"u"))?.[0] ?? null
    : matchWord(term,text,english);
  const onlyTerms = request.words.reduce((value, word) => {
    const found = match(word.term,value);
    return found ? value.replace(found, " ") : value;
  }, answer).match(/[\p{L}\p{M}]+/gu)?.length ?? 0;
  const list = (!unspaced && tokens.length < 3) || onlyTerms === 0;
  return request.words.map(word => {
    const matchedForm = match(word.term,answer);
    const wrong = english && ((word.term === "eventually" && /\beventually\s+(?:ago|years old)\b/i.test(answer))
      || (word.term === "overcome" && /\bovercom(?:e|es|ing)|\bovercame/i.test(answer) && /\boverc(?:ome|ame|omes|oming)\s+(?:to|at|in)\s+(?:a |the |my )?(?:home|school|office|party)\b/i.test(answer)));
    return {word:word.term, used:!!matchedForm, correct:!!matchedForm && !list && !wrong,matchedForm,
      explanation:!matchedForm ? "Слово не использовано." : list ? "Употребите слово в контексте ответа." : wrong ? "Проверьте значение слова в этом контексте." : null};
  });
}

export function demoContinuation(request:TutorRequest):string {
  if (request.settings.target!=="English") return demoQuestion(request).question;
  const hint=followUps[normalize(request.words[0]?.term ?? "")];
  return hint && !request.history.at(-2)?.text.includes(hint) ? hint : demoQuestion(request).question;
}

export function demoEvaluate(request: TutorRequest): Evaluation {
  const answer=request.answer ?? "";
  const english=request.settings.target==="English";
  const wordAnalysis=demoWordAnalysis(request);
  let correctedAnswer = answer;
  const mistakes: Evaluation["mistakes"] = [];
  const rules = [
    {pattern:/\b(?:have|has) visited\b/i, correction:"visited", type:"grammar", explanation:"Yesterday требует Past Simple.", enabled:/\byesterday\b/i.test(answer)},
    {pattern:/\bdiscuss(?:ed|es|ing)? about\b/i, correction:"", type:"prepositions", explanation:"После discuss прямое дополнение употребляется без about.", enabled:true},
  ] as const;
  for (const rule of rules) {
    const original = english && rule.enabled ? correctedAnswer.match(rule.pattern)?.[0] : undefined;
    if (original) {
      const correction = rule.correction || original.replace(/ about$/i,"");
      correctedAnswer = correctedAnswer.replace(original,correction);
      mistakes.push({original,correction,type:rule.type,explanation:rule.explanation,severity:"error"});
    }
  }
  const missing = wordAnalysis.filter(word => !word.correct).map(word => word.word);
  const fallback = generalFollowUps.find(question => !request.history.slice(-3).some(message => message.text.includes(question))) ?? generalFollowUps[0];
  const hint = followUps[normalize(missing[0] ?? "")];
  const nextQuestion = missing.length === 1 && missing[0] === "eventually"
    ? (/speaking|english/i.test(request.history.map(item => item.text).join(" ") + answer)
      ? "What eventually helped you become more confident when speaking English?"
      : "What eventually happened, and how did it affect you?")
    : hint && !request.history.at(-1)?.text.includes(hint) ? hint : fallback;
  return {
    reply:missing.length ? "" : english ? "Thanks for sharing your experience." : "",
    wordAnalysis, allWordsUsed:missing.length === 0, correctedAnswer,
    nativeSpeakerVersion:/^Yesterday I have visited my friend and we discussed about our plans\.?$/i.test(answer)
      ? "I went to see a friend yesterday, and we talked about our plans." : correctedAnswer,
    mistakes, naturalnessScore:0, nextQuestion:english ? nextQuestion : demoQuestion(request).question, examples:[],
  };
}
