export interface SpeechToText {
  transcribe(audio: Blob, language: string, signal?: AbortSignal): Promise<string>;
}
export interface TextToSpeech {
  synthesize(text: string, language: string, signal?: AbortSignal): Promise<Blob>;
}
