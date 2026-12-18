import type { Settings } from "./schema";

const sessionLanguages: Record<Settings["target"], string> = {
  English:"en", Русский:"ru", Español:"es", Français:"fr", Deutsch:"de",
  Italiano:"it", Português:"pt", 日本語:"ja", 中文:"zh", 한국어:"ko", العربية:"ar",
};

export const voiceLanguages = {
  en:"English", ru:"Русский", nl:"Nederlands", de:"Deutsch", fr:"Français",
  es:"Español", uk:"Українська", it:"Italiano", pt:"Português", ja:"日本語",
  zh:"中文", ko:"한국어", ar:"العربية", pl:"Polski", tr:"Türkçe", hi:"हिन्दी",
} as const;

export const cloudVoices = ["nova", "onyx", "marin", "cedar", "alloy", "coral", "echo", "shimmer"] as const;

export const voices = {
  nova:"Nova · женский голос", onyx:"Onyx · мужской голос",
  marin:"Marin", cedar:"Cedar", alloy:"Alloy", coral:"Coral", echo:"Echo", shimmer:"Shimmer",
  device:"Голос устройства",
} satisfies Record<typeof cloudVoices[number] | "device",string>;

export const voiceSamples: Record<Settings["target"], string> = {
  English:"Hello! Let’s talk about something you enjoy.",
  Русский:"Привет! Давайте поговорим о том, что вам нравится.",
  Español:"¡Hola! Hablemos de algo que te guste.",
  Français:"Bonjour ! Parlons de quelque chose qui vous plaît.",
  Deutsch:"Hallo! Sprechen wir über etwas, das Ihnen gefällt.",
  Italiano:"Ciao! Parliamo di qualcosa che ti piace.",
  Português:"Olá! Vamos falar sobre algo de que você gosta.",
  日本語:"こんにちは。好きなことについて話しましょう。",
  中文:"你好！我们来聊聊你喜欢的事情吧。",
  한국어:"안녕하세요! 좋아하는 것에 대해 이야기해 봐요.",
  العربية:"مرحبًا! لنتحدث عن شيء تستمتع به.",
};
export type Voice = keyof typeof voices;
export type VoiceSettings = {language:string;voice:Voice;speed:number;autoTutor?:boolean};
export type VoiceEntry = {id:string;text:string;language:string;created:string;translation?:{text:string;language:string}};
export const defaultVoiceSettings:VoiceSettings = {language:"auto",voice:"nova",speed:1,autoTutor:false};
export const sessionLanguage = (target:Settings["target"]) => sessionLanguages[target];
