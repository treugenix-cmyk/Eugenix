import type { Voice } from "./voice-config";
import { dictionaryTranslationSchema, englishEntrySuggestionSchema } from "./schema";

export type RecordingState = "idle" | "starting" | "recording" | "paused" | "processing";
export type PlaybackState = "idle" | "loading" | "playing" | "paused";
export type VoiceState = {
  recording:RecordingState; playback:PlaybackState; playingId:string|null; lastPlayedId:string|null;
  level:number; word:{start:number;length:number}|null; error:string;
};
const initialState:VoiceState = {recording:"idle",playback:"idle",playingId:null,lastPlayedId:null,level:0,word:null,error:""};
const sampleRate = 16_000;
const maximumSamples = sampleRate * 45;

function downsample(frames:Float32Array, rate:number):Float32Array {
  if (rate===sampleRate) return frames;
  const ratio=rate/sampleRate;
  const result=new Float32Array(Math.floor(frames.length/ratio));
  for (let index=0;index<result.length;index++) {
    const start=Math.floor(index*ratio);
    const end=Math.max(start+1,Math.floor((index+1)*ratio));
    let sum=0;
    for (let sample=start;sample<end;sample++) sum+=frames[sample];
    result[index]=sum/(end-start);
  }
  return result;
}

export function pcmToWave(frames:Float32Array[], samples:number):Blob {
  const buffer = new ArrayBuffer(44 + 2*samples);
  const view = new DataView(buffer);
  function ascii(offset:number, value:string) {
    for (const [index,char] of [...value].entries()) view.setUint8(offset+index,char.charCodeAt(0));
  }
  ascii(0,"RIFF");view.setUint32(4,buffer.byteLength-8,true);ascii(8,"WAVE");ascii(12,"fmt ");
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true);view.setUint32(28,2*sampleRate,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);ascii(36,"data");view.setUint32(40,2*samples,true);
  let offset=44;
  for (const frame of frames) for (const value of frame) {
    const clipped=Math.max(-1,Math.min(1,value));
    view.setInt16(offset,clipped*(clipped<0 ? 32768 : 32767),true);
    offset+=2;
  }
  return new Blob([buffer],{type:"audio/wav"});
}

async function voiceRequest(path:string, options:RequestInit, signal?:AbortSignal) {
  const timeout=AbortSignal.timeout(25_000);
  try {
    const response=await fetch(`/api/voice${path}`,{...options,method:"POST",signal:signal ? AbortSignal.any([signal,timeout]) : timeout});
    if (!response.ok) {
      const body:unknown=await response.json().catch(()=>null);
      throw new Error(body && typeof body==="object" && "error" in body && typeof body.error==="string"
        ? body.error : "Голосовой сервис недоступен. Попробуйте ещё раз.");
    }
    return response;
  } catch (error) {
    if (timeout.aborted) throw new Error("Истекло время ожидания голосового сервиса.");
    if (error instanceof TypeError) throw new Error("Нет соединения с голосовым сервисом.");
    throw error;
  }
}

const sendJson = (body:object,signal?:AbortSignal) => voiceRequest("",{
  headers:{"Content-Type":"application/json"},body:JSON.stringify(body),
},signal);

type Capture = {
  language:string; context:AudioContext; controller:AbortController;
  stream?:MediaStream; node?:AudioWorkletNode; source?:MediaStreamAudioSourceNode;
  timer?:ReturnType<typeof setInterval>; preview?:AbortController; flush?:()=>void;
  frames:Float32Array[]; samples:number; heard:boolean; lastPreview:number;
  onText:(text:string,final:boolean)=>void; latestText:string;
};
type AudioPlayback = {buffer:AudioBuffer;node?:AudioBufferSourceNode;offset:number;started:number};
type PlaybackRequest = {id:string;text:string;language:string};

export class VoiceService {
  private state:VoiceState=initialState;
  private listeners=new Set<()=>void>();
  private capture?:Capture;
  private playbackContext?:AudioContext;
  private playbackJob?:AbortController;
  private audio?:AudioPlayback;
  private lastAudio?:{key:string;buffer:AudioBuffer};
  private last?:PlaybackRequest;
  private utterance?:SpeechSynthesisUtterance;
  private voice:Voice="nova";
  private speed=1;

  subscribe = (listener:()=>void) => {this.listeners.add(listener);return ()=>this.listeners.delete(listener);};
  getSnapshot = () => this.state;
  getServerSnapshot = () => initialState;

  private update(change:Partial<VoiceState>) {
    this.state={...this.state,...change};
    for (const listener of this.listeners) listener();
  }

  clearError() {this.update({error:""});}

  async transcribeAudio(audio:Blob, language="auto",signal?:AbortSignal) {
    const path=language==="auto" ? "" : `?language=${encodeURIComponent(language)}`;
    const response=await voiceRequest(path,{headers:{"Content-Type":"audio/wav"},body:audio},signal);
    const result=await response.json();
    return String(result.text ?? "").trim();
  }

  async detectLanguage(text:string,signal?:AbortSignal) {
    return (await (await sendJson({action:"detect",text},signal)).json()).language as string;
  }

  async translateText(text:string,language:string,signal?:AbortSignal) {
    return (await (await sendJson({action:"translate",text,language},signal)).json()) as {text:string;language:string};
  }

  async translateWord(text:string,source:"English"|"Русский",signal?:AbortSignal) {
    const response=await sendJson({action:"dictionary-translate",text,source},signal);
    const translation=dictionaryTranslationSchema.safeParse(await response.json());
    if (!translation.success) throw new Error("Не удалось прочитать варианты перевода.");
    return translation.data;
  }

  async suggestEnglishEntry(text:string,signal?:AbortSignal) {
    const response=await sendJson({action:"dictionary-entry",text},signal);
    const result=englishEntrySuggestionSchema.safeParse(await response.json());
    if (!result.success) throw new Error("Не удалось прочитать перевод и примеры.");
    return result.data;
  }

  async startRecording(language:string,onText:Capture["onText"],{preview=true}:{preview?:boolean}={}) {
    if (this.capture) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext==="undefined" || typeof AudioWorkletNode==="undefined") {
      this.update({error:"Запись недоступна в этом браузере. Откройте приложение по HTTPS в современном браузере."});return;
    }
    this.stopSpeech();
    this.update({recording:"starting",error:""});
    let context:AudioContext;
    try { context=new AudioContext({sampleRate}); }
    catch {
      try { context=new AudioContext(); }
      catch {this.update({recording:"idle",error:"Не удалось открыть аудиоустройство."});return;}
    }
    const capture:Capture={context,language,onText,controller:new AbortController(),frames:[],samples:0,heard:false,lastPreview:0,latestText:""};
    this.capture=capture;
    const resume=context.resume().catch(()=>{});
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if (this.capture!==capture) {stream.getTracks().forEach(track=>track.stop());return;}
      capture.stream=stream;
      for (const track of stream.getAudioTracks()) track.addEventListener("ended",()=>void this.stopRecording(),{once:true,signal:capture.controller.signal});
      await resume;
      await context.audioWorklet.addModule("/voice-capture.js");
      if (this.capture!==capture) return;
      const node=new AudioWorkletNode(context,"voice-capture",{outputChannelCount:[1]});
      capture.node=node;
      const source=context.createMediaStreamSource(stream);
      capture.source=source;
      node.port.onmessage=({data})=>{
        if (this.capture!==capture) return;
        if (data==="flushed") {capture.flush?.();return;}
        if (this.state.recording!=="recording" && this.state.recording!=="processing") return;
        if (!(data instanceof Float32Array)) return;
        const frame=downsample(data,context.sampleRate).subarray(0,maximumSamples-capture.samples);
        if (!frame.length) return;
        const rms=Math.sqrt(frame.reduce((sum,value)=>sum+value*value,0)/frame.length);
        if (rms>0.006) capture.heard=true;
        capture.frames.push(frame);capture.samples+=frame.length;
        if (this.state.recording==="recording") this.update({level:Math.min(1,rms*14)});
        if (capture.samples===maximumSamples && this.state.recording==="recording") void this.stopRecording();
      };
      this.update({recording:"recording"});
      source.connect(node).connect(context.destination);
      if (preview) capture.timer=setInterval(()=>void this.preview(capture),3500);
    } catch (error) {
      if (this.capture!==capture) return;
      this.cancelRecording();
      this.update({error:error instanceof DOMException && ["NotAllowedError","SecurityError"].includes(error.name)
        ? "Микрофон заблокирован. Разрешите доступ в настройках сайта."
        : error instanceof DOMException && error.name==="NotFoundError" ? "Микрофон не найден."
        : "Не удалось начать запись. Проверьте доступ к микрофону."});
    }
  }

  private async preview(capture:Capture) {
    if (this.state.recording!=="recording" || !capture.heard || capture.preview || capture.samples<=capture.lastPreview) return;
    const preview=new AbortController();
    capture.preview=preview;
    capture.lastPreview=capture.samples;
    try {
      const text=await this.transcribeAudio(pcmToWave(capture.frames,capture.samples),capture.language,preview.signal);
      if (this.capture===capture && !preview.signal.aborted && text && this.state.recording==="recording") {
        capture.latestText=text;capture.onText(text,false);
      }
    } catch { /* The final transcription reports any provider error. */ }
    finally {if (capture.preview===preview) capture.preview=undefined;}
  }

  pauseRecording() {
    if (this.state.recording!=="recording") return;
    this.capture?.preview?.abort();
    this.capture?.stream?.getAudioTracks().forEach(track=>{track.enabled=false;});
    this.update({recording:"paused",level:0});
  }

  resumeRecording() {
    if (this.state.recording!=="paused") return;
    this.stopSpeech();
    this.capture?.stream?.getAudioTracks().forEach(track=>{track.enabled=true;});
    this.update({recording:"recording"});
  }

  async stopRecording() {
    const capture=this.capture;
    if (!capture || !["recording","paused"].includes(this.state.recording)) return;
    this.update({recording:"processing",level:0});
    capture.preview?.abort();
    clearInterval(capture.timer);
    capture.source?.disconnect();
    if (capture.node) {
      await new Promise<void>(resolve=>{
        const timer=setTimeout(resolve,200);
        capture.flush=()=>{clearTimeout(timer);resolve();};
        capture.node?.port.postMessage("flush");
      });
    }
    this.releaseMicrophone(capture);
    if (this.capture!==capture) return;
    try {
      const text=capture.heard ? await this.transcribeAudio(pcmToWave(capture.frames,capture.samples),capture.language,capture.controller.signal) : "";
      if (this.capture!==capture) return;
      if (text) capture.onText(text,true);
      else if (capture.latestText) capture.onText(capture.latestText,true);
      else this.update({error:"Речь не распознана. Попробуйте записать ответ ещё раз."});
    } catch (error) {
      if (this.capture!==capture) return;
      if (capture.latestText) capture.onText(capture.latestText,true);
      this.update({error:error instanceof Error ? error.message : "Не удалось распознать речь."});
    } finally {
      if (this.capture===capture) {this.capture=undefined;this.update({recording:"idle"});}
    }
  }

  private releaseMicrophone(capture:Capture) {
    clearInterval(capture.timer);
    capture.source?.disconnect();
    capture.node?.disconnect();capture.node?.port.close();
    capture.stream?.getTracks().forEach(track=>track.stop());
    if (capture.context.state!=="closed") void capture.context.close().catch(()=>{});
  }

  cancelRecording() {
    const capture=this.capture;
    if (!capture) return;
    this.capture=undefined;
    capture.controller.abort();
    capture.preview?.abort();
    capture.flush?.();
    this.releaseMicrophone(capture);
    this.update({recording:"idle",level:0});
  }

  setVoice(voice:Voice) {this.voice=voice;}

  setPlaybackSpeed(speed:number) {
    const next=Math.max(0.5,Math.min(2,speed));
    if (!Number.isFinite(next)) return;
    if (this.audio?.node && this.playbackContext) {
      this.audio.offset+=(this.playbackContext.currentTime-this.audio.started)*this.speed;
      this.audio.started=this.playbackContext.currentTime;
      this.audio.node.playbackRate.value=next;
    }
    this.speed=next;
  }

  async speakText(id:string,text:string,language="auto") {
    if (!text.trim() || this.capture) return;
    this.stopSpeech();
    const job=new AbortController();
    this.playbackJob=job;
    this.last={id,text,language};
    this.update({playingId:id,lastPlayedId:id,playback:"loading",error:""});
    try {
      if (this.voice==="device") {
        await this.speakOnDevice(text,language,job);
        return;
      }
      const context=this.playbackContext??=new AudioContext();
      await context.resume();
      if (job.signal.aborted) return;
      const voice=this.voice;
      const key=JSON.stringify([text,language,voice]);
      const cached=this.lastAudio;
      let buffer:AudioBuffer;
      if (cached?.key===key) buffer=cached.buffer;
      else {
        const response=await sendJson({action:"speak",text,language,voice},job.signal);
        buffer=await context.decodeAudioData(await response.arrayBuffer());
      }
      if (job.signal.aborted) return;
      this.lastAudio={key,buffer};
      this.audio={buffer,offset:0,started:0};
      this.playAudio();
    } catch (error) {
      if (job.signal.aborted) return;
      this.stopSpeech();
      this.update({error:error instanceof Error ? error.message : "Не удалось озвучить текст."});
    }
  }

  private async speakOnDevice(text:string,language:string,job:AbortController) {
    if (!("speechSynthesis" in window)) throw new Error("Голос устройства недоступен в этом браузере.");
    const detected=language==="auto" ? await this.detectLanguage(text,job.signal) : language;
    if (job.signal.aborted) return;
    if (detected==="und") throw new Error("Не удалось определить язык для голоса устройства.");
    const utterance=new SpeechSynthesisUtterance(text);
    utterance.lang=detected;
    utterance.rate=this.speed;
    const voice=window.speechSynthesis.getVoices().find(candidate=>candidate.lang.toLowerCase().split("-")[0]===detected.toLowerCase().split("-")[0]);
    if (voice) utterance.voice=voice;
    this.utterance=utterance;
    utterance.onboundary=event=>{
      if (this.utterance!==utterance || event.name!=="word") return;
      const length=event.charLength || text.slice(event.charIndex).match(/^\S+/u)?.[0].length || 1;
      this.update({word:{start:event.charIndex,length}});
    };
    utterance.onend=()=>{if (this.utterance===utterance) this.stopSpeech();};
    utterance.onerror=()=>{
      if (this.utterance!==utterance) return;
      this.stopSpeech();this.update({error:"Голос устройства недоступен для этого текста. Выберите голос OpenAI."});
    };
    window.speechSynthesis.speak(utterance);
    this.update({playback:"playing"});
  }

  private playAudio() {
    const context=this.playbackContext;
    const audio=this.audio;
    if (!context || !audio) return;
    if (audio.offset>=audio.buffer.duration) {this.stopSpeech();return;}
    const node=context.createBufferSource();
    node.buffer=audio.buffer;node.playbackRate.value=this.speed;
    node.connect(context.destination);
    audio.node=node;audio.started=context.currentTime;
    node.onended=()=>{if (this.audio?.node===node) this.stopSpeech();};
    node.start(0,audio.offset);
    this.update({playback:"playing"});
  }

  pauseSpeech() {
    if (this.state.playback!=="playing") return;
    if (this.utterance) window.speechSynthesis.pause();
    const audio=this.audio;
    if (audio?.node && this.playbackContext) {
      audio.offset+=(this.playbackContext.currentTime-audio.started)*this.speed;
      const node=audio.node;audio.node=undefined;node.stop();node.disconnect();
    }
    this.update({playback:"paused"});
  }

  resumeSpeech() {
    if (this.state.playback!=="paused" || this.capture) return;
    if (this.utterance) {window.speechSynthesis.resume();this.update({playback:"playing"});}
    else this.playAudio();
  }

  stopSpeech() {
    this.playbackJob?.abort();this.playbackJob=undefined;
    const node=this.audio?.node;
    this.audio=undefined;
    if (node) {node.onended=null;node.stop();node.disconnect();}
    if (this.utterance) {this.utterance=undefined;window.speechSynthesis.cancel();}
    if (this.state.playback!=="idle") this.update({playingId:null,playback:"idle",word:null});
  }

  repeatSpeech() {
    if (this.last) return this.speakText(this.last.id,this.last.text,this.last.language);
  }

  dispose() {
    this.cancelRecording();this.stopSpeech();
    if (this.playbackContext?.state !== "closed") void this.playbackContext?.close().catch(()=>{});
    this.playbackContext=undefined;
    this.lastAudio=undefined;
  }
}
