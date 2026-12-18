import type {Store} from "./session";
import type {VoiceEntry,VoiceSettings} from "./voice-config";

export function serializeUserBackup(store:Store,settings:VoiceSettings,history:VoiceEntry[],exportedAt=new Date().toISOString(),pendingChanges?:unknown) {
  const {version,learningEvents,statTargets,cardSets,vocabulary,settings:learningSettings,stats,errors,history:learningHistory,dialogues,session,theme,draft,
    interruptedReply,topicSessions,dialogueTopics,activeTopicId,hanziProgress,hanziLesson,hanziNotebook}=store;
  return JSON.stringify({
    format:"lingua-coach-user-backup",version:1,exportedAt,
    store:{version,learningEvents,statTargets,cardSets,vocabulary,settings:learningSettings,stats,errors,history:learningHistory,dialogues,session,theme,draft,
      interruptedReply,topicSessions,dialogueTopics,activeTopicId,hanziProgress,hanziLesson,hanziNotebook},
    voice:{settings,history},
    pendingChanges,
  },null,2);
}
