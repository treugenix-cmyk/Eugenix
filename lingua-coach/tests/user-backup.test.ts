import {expect,it} from "vitest";
import {initialStore} from "../lib/session";
import {serializeUserBackup} from "../lib/user-backup";
import {defaultVoiceSettings} from "../lib/voice-config";

it("exports a versioned copy of user data and omits unrelated storage fields",()=>{
  const store=initialStore();
  const source={...store,accessToken:"outside-store-model"};
  const voiceHistory=[{id:"note",language:"zh",text:"休",created:"2026-11-30"}];
  const raw=serializeUserBackup(source,defaultVoiceSettings,voiceHistory,"2026-11-30T00:00:00Z");
  expect(JSON.parse(raw)).toEqual({format:"lingua-coach-user-backup",version:1,exportedAt:"2026-11-30T00:00:00Z",
    store:JSON.parse(JSON.stringify(store)),voice:{settings:defaultVoiceSettings,history:voiceHistory}});
  expect(raw).not.toContain(source.accessToken);
});
