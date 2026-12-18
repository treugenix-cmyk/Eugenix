import { z } from "zod";

export const topics = ["Личный опыт", "Путешествия", "Работа и карьера", "Технологии", "Образование", "Психология", "Отношения", "Бизнес", "Культура", "Повседневная жизнь", "Будущее", "Наука", "Принятие решений", "Общество"] as const;
const englishTopicNames:Record<(typeof topics)[number],string>={
  "Личный опыт":"Personal Experience", "Путешествия":"Traveling", "Работа и карьера":"Work and Careers",
  "Технологии":"Technology", "Образование":"Education", "Психология":"Psychology",
  "Отношения":"Relationships", "Бизнес":"Business", "Культура":"Culture",
  "Повседневная жизнь":"Everyday Life", "Будущее":"The Future", "Наука":"Science",
  "Принятие решений":"Decision Making", "Общество":"Society",
};
export function topicLabel(topic:string,target:string) {
  if (target!=="English") return topic;
  if (topic==="Случайная") return "Random";
  return Object.hasOwn(englishTopicNames,topic) ? englishTopicNames[topic as keyof typeof englishTopicNames] : topic;
}
export const phraseDetailsSchema=z.object({translation:z.string().trim().max(240),pinyin:z.string().trim().max(150)});
export const phraseDetailsMapSchema=z.record(z.string(),phraseDetailsSchema);

export const languages = ["English", "Русский", "Español", "Français", "Deutsch", "Italiano", "Português", "日本語", "中文", "한국어", "العربية"] as const;
export const settingsSchema = z.object({
  target: z.enum(languages), native: z.enum(languages), level: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]),
  words: z.number().int().min(1).max(5), tasks: z.number().int().min(1).max(50),
  topic: z.string().trim().min(1).max(120), strictness: z.enum(["Мягкая", "Обычная", "Строгая"]),
  advance: z.enum(["Ручной", "Автоматический"]), mode: z.enum(["demo", "ai"]),
});
export type Settings = z.infer<typeof settingsSchema>;
export const defaults: Settings = {target:"English", native:"Русский", level:"B2", words:3, tasks:10, topic:"Случайная", strictness:"Обычная", advance:"Ручной", mode:"demo"};
export const maxWordTranslations = 10;
export const dictionaryTranslationSchema = z.object({
  language:z.enum(["ru","en","es","fr","de","it","pt","ja","zh","ko","ar","auto"]),
  variants:z.array(z.object({text:z.string().trim().min(1).max(240),kind:z.enum(["translation","explanation"])})).min(1),
});
export type DictionaryTranslation = z.infer<typeof dictionaryTranslationSchema>;
const wordExampleSchema = z.object({
  text:z.string().trim().min(1).max(600),translation:z.string().trim().max(1000),translationRemoved:z.boolean().optional(),
});
export type WordExample = z.infer<typeof wordExampleSchema>;
export const maxWordExamples = 3;
export const englishEntrySuggestionSchema = z.object({
  translation:z.string().trim().min(1).max(240),
  examples:z.array(wordExampleSchema.extend({text:z.string().trim().min(1).max(240),translation:z.string().trim().min(1).max(240)})).min(2).max(maxWordExamples),
});
export type EnglishEntrySuggestion = z.infer<typeof englishEntrySuggestionSchema>;
export const englishLexicalSuggestionSchema=z.object({
  ipa:z.string().trim().min(1).max(250).regex(/^[\p{Script=Latin}\p{M}ɡθˈˌːˑ.‿\s]+$/u),
  synonyms:z.array(z.string().trim().min(1).max(120)).max(12),
});
export type EnglishLexicalSuggestion=z.infer<typeof englishLexicalSuggestionSchema>;
export const wordSchema = z.object({
  id:z.string().max(100),term:z.string().min(1).max(120),translation:z.string().max(240),
  example:z.string().max(600),language:z.enum(languages),
  translationDetails:dictionaryTranslationSchema.optional(),
  examples:z.array(wordExampleSchema).min(1).optional(),
  englishLexical:englishLexicalSuggestionSchema.extend({key:z.string()}).optional(),
  ipaOverride:z.string().max(250).optional(),
  phrases:z.array(z.string()).optional(),
  optionBank:z.partialRecord(z.enum(["translation","synonym","example","phrase"]),z.object({key:z.string(),items:z.array(z.string()),phraseDetails:phraseDetailsMapSchema.optional()})).optional(),
  archivedExamples:z.array(wordExampleSchema).optional(),
  savedSynonyms:z.array(z.string().trim().min(1).max(120)).optional(),
});
export const messageSchema = z.object({role:z.enum(["tutor","learner"]), text:z.string().max(6000)});
export const tutorRequest = z.object({
  action:z.enum(["question","evaluate"]), settings:settingsSchema, topic:z.string().trim().min(1).max(120),
  purpose:z.enum(["vocabulary","conversation","feedback"]).optional(),
  generateWords:z.boolean().optional(),
  resume:z.boolean().optional(),
  words:z.array(wordSchema).max(5), history:z.array(messageSchema).max(24),
  answer:z.string().trim().min(1).max(4000).nullable(), turn:z.number().int().nonnegative(),
}).refine(data => data.action === "evaluate" ? data.answer !== null : data.answer === null);
const wordAnalysis = z.object({word:z.string(), used:z.boolean(), correct:z.boolean(), matchedForm:z.string().nullable(), explanation:z.string().nullable()});
const mistake = z.object({original:z.string(), correction:z.string(), type:z.enum(["grammar","vocabulary","word order","prepositions","articles","collocations","naturalness","style"]), explanation:z.string(), severity:z.enum(["error","suggestion"])});
export const evaluationSchema = z.object({
  reply:z.string(), wordAnalysis:z.array(wordAnalysis), nextQuestion:z.string(), allWordsUsed:z.boolean(),
  correctedAnswer:z.string(), nativeSpeakerVersion:z.string(), mistakes:z.array(mistake),
  naturalnessScore:z.number(), examples:z.array(z.object({word:z.string(), example:z.string()})),
});
export const questionModelSchema = z.object({question:z.string(), topic:z.string(), examples:z.array(z.object({word:z.string(), example:z.string()}))});
const generatedWords=z.array(z.object({term:z.string().trim().min(1).max(120),translation:z.string().trim().max(240)})).max(5);
export const questionSchema=questionModelSchema.extend({topic:z.string().trim().min(1).max(120),generatedWords:generatedWords.optional()});
export const questionWithWordsSchema=questionModelSchema.extend({generatedWords:z.array(z.object({term:z.string(),translation:z.string()}))});
export type Word = z.infer<typeof wordSchema>;
export type TutorRequest = z.infer<typeof tutorRequest>;
export type Evaluation = z.infer<typeof evaluationSchema>;
export type Question = z.infer<typeof questionSchema>;
export type Message = z.infer<typeof messageSchema> & { feedback?: Evaluation };
