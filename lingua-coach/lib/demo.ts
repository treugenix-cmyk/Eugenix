import { topics, type Evaluation, type Question, type TutorRequest } from "./schema";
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

export function demoQuestion(request: TutorRequest): Question {
  const terms = request.words.map(word => word.term).join("|");
  const prior = request.history.some(message => message.role === "learner");
  let question = prompts[topics.indexOf(request.topic)];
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

export function demoEvaluate(request: TutorRequest): Evaluation {
  const answer = request.answer ?? "";
  const english = request.settings.target === "English";
  const tokens = answer.match(/[\p{L}\p{M}]+/gu) ?? [];
  const onlyTerms = request.words.reduce((value, word) => {
    const match = matchWord(word.term, value, english);
    return match ? value.replace(match, " ") : value;
  }, answer).match(/[\p{L}\p{M}]+/gu)?.length ?? 0;
  const list = tokens.length < 3 || onlyTerms === 0;
  const wordAnalysis = request.words.map(word => {
    const matchedForm = matchWord(word.term, answer, english);
    const wrong = english && ((word.term === "eventually" && /\beventually\s+(?:ago|years old)\b/i.test(answer))
      || (word.term === "overcome" && /\bovercom(?:e|es|ing)|\bovercame/i.test(answer) && /\boverc(?:ome|ame|omes|oming)\s+(?:to|at|in)\s+(?:a |the |my )?(?:home|school|office|party)\b/i.test(answer)));
    return {word:word.term, used:!!matchedForm, correct:!!matchedForm && !list && !wrong,matchedForm,
      explanation:!matchedForm ? "Слово не использовано." : list ? "Употребите слово в контексте ответа." : wrong ? "Проверьте значение слова в этом контексте." : null};
  });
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
    reply:missing.length ? "" : "Thanks for sharing your experience.",
    wordAnalysis, allWordsUsed:missing.length === 0, correctedAnswer,
    nativeSpeakerVersion:/^Yesterday I have visited my friend and we discussed about our plans\.?$/i.test(answer)
      ? "I went to see a friend yesterday, and we talked about our plans." : correctedAnswer,
    mistakes, naturalnessScore:0, nextQuestion, examples:[],
  };
}
