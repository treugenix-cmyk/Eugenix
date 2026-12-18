import {restoreNotebook} from "./hanzi-mnemonics";
import { initialStore, type Store } from "./session";
import { settingsSchema, wordSchema } from "./schema";

const KEY = "lingua-coach-v1";
export const StorageService = {
  load(): Store {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (data?.version === 1 && wordSchema.array().safeParse(data.vocabulary).success &&
          settingsSchema.safeParse(data.settings).success && Array.isArray(data.history) &&
          data.stats && data.errors && typeof data.draft === "string" &&
          (data.session === null || (Array.isArray(data.session?.targets) && Array.isArray(data.session?.messages)))) {
        if (!data.hanziNotebook) return data;
        const hanziNotebook=restoreNotebook(data.hanziNotebook);
        if (hanziNotebook===data.hanziNotebook) return data;
        const migrated={...data,hanziNotebook};
        // Save the active records and their technical backup together.
        StorageService.save(migrated);
        return migrated;
      }
    } catch {}
    return initialStore(false);
  },
  save(store:Store) {
    try { localStorage.setItem(KEY,JSON.stringify(store)); return true; }
    catch { return false; }
  },
};
