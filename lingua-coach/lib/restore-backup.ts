import {z} from "zod";
import {settingsSchema,wordSchema} from "./schema";
import {voices} from "./voice-config";
import {applyChanges,changesBetween,fromRecords,toRecords,type Conflict,type UserData} from "./sync-state";

const id=z.string().min(1);
const date=z.string();
const voiceEntry=z.object({id,text:z.string(),language:z.string(),created:date,translation:z.object({text:z.string(),language:z.string()}).optional()});
const association=z.object({id,text:z.string(),language:settingsSchema.shape.native,savedAt:date});
const hanziCard=z.object({id,char:z.string().regex(/^\p{Script=Han}{1,24}$/u),pinyin:z.string(),meaning:z.string(),
  language:settingsSchema.shape.native,parts:z.array(z.string()),savedAt:date,associations:z.array(association),examples:z.array(z.string()).optional()});
const sets=z.object({sets:z.array(z.object({id,name:z.string(),language:z.enum(["en","zh"]),createdAt:date,updatedAt:date})),
  links:z.array(z.object({setId:id,cardId:id,addedAt:date})),
  filters:z.record(z.string(),z.array(z.string()))});
const session=z.looseObject({id,started:date,topic:z.string(),settings:settingsSchema,targets:z.array(z.looseObject({word:wordSchema,status:z.string()})),
  messages:z.array(z.looseObject({role:z.enum(["learner","tutor"]),text:z.string()})),recent:z.array(id),completed:z.number(),skipped:z.number(),phase:z.string(),walkthrough:z.boolean()});
const identity=z.object({id});
const backup=z.object({
  format:z.literal("lingua-coach-user-backup"),version:z.literal(1),exportedAt:date,
  store:z.looseObject({
    version:z.literal(1),vocabulary:z.array(wordSchema),settings:settingsSchema,
    learningEvents:z.record(z.string(),z.object({target:z.string(),kind:z.enum(["stats","error","hanziProgress"]),
      counts:z.record(z.string(),z.number().nonnegative()),last:z.string().optional()})).optional(),
    statTargets:z.record(z.string(),z.string()).optional(),
    theme:z.enum(["light","dark"]),draft:z.string(),session:session.nullable(),history:z.array(identity),
    dialogues:z.array(z.looseObject({id,messages:z.array(identity),words:z.array(wordSchema)})).optional(),
    dialogueTopics:z.array(z.object({id,title:z.string().min(1).max(120),original:z.string().optional()})).optional(),activeTopicId:id.optional(),
    topicSessions:z.record(z.string(),z.looseObject({session,draft:z.string()})).optional(),
    stats:z.record(z.string(),z.object({shown:z.number(),success:z.number(),failed:z.number(),lastUsed:z.string().nullable()})),
    errors:z.record(z.string(),z.number()),cardSets:sets.optional(),
    hanziNotebook:z.looseObject({cards:z.array(hanziCard),lessons:z.record(z.string(),z.object({index:z.number(),stage:z.string()})),
      category:z.enum(["single","double"]),translations:z.record(z.string(),z.string()).optional(),
      exampleBanks:z.record(z.string(),z.looseObject({items:z.array(z.looseObject({id,text:z.string(),translation:z.string()}))})).optional(),
      testResults:z.array(z.looseObject({id,date})).optional(),practiceResults:z.array(z.looseObject({id,date})).optional(),
    }).optional(),
  }),
  voice:z.object({settings:z.object({language:z.string(),voice:z.enum(Object.keys(voices) as [keyof typeof voices,...(keyof typeof voices)[]]),
    speed:z.number().min(.5).max(2),autoTutor:z.boolean().optional()}),history:z.array(voiceEntry)}),
});

export function parseUserBackup(text:string):UserData {
  const raw:unknown=JSON.parse(text);
  backup.parse(raw);
  // Validation checks known fields, while retaining additional historical fields.
  const data=raw as UserData;
  return {store:data.store,voice:data.voice};
}

export function mergeUserBackup(current:UserData,imported:UserData) {
  const records=toRecords(current);
  const conflicts:Conflict[]=[];
  applyChanges(records,changesBetween({},toRecords(imported),true),conflicts);
  return {value:fromRecords(records,current),conflicts};
}
