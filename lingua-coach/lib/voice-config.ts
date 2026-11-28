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

export const voices = {
  nova:"Nova · женский голос", onyx:"Onyx · мужской голос",
  marin:"Marin", cedar:"Cedar", device:"Голос устройства",
} as const;
export type Voice = keyof typeof voices;
export type VoiceSettings = {language:string;voice:Voice;speed:number};
export type VoiceEntry = {id:string;text:string;language:string;created:string;translation?:{text:string;language:string}};
export const defaultVoiceSettings:VoiceSettings = {language:"auto",voice:"nova",speed:1};
export const sessionLanguage = (target:Settings["target"]) => sessionLanguages[target];
