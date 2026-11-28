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
          (data.session === null || (Array.isArray(data.session?.targets) && Array.isArray(data.session?.messages)))) return data;
    } catch {}
    return initialStore();
  },
  save(store:Store) {
    try { localStorage.setItem(KEY,JSON.stringify(store)); return true; }
    catch { return false; }
  },
};
