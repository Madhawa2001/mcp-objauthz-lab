import { createStore } from "./store.js";

const RUN_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** In-memory lab runs shared by the learner's four actor tokens. */
export function createRunRegistry() {
  const runs = new Map();

  const keyFor = (runId) => {
    if (!RUN_ID.test(runId)) throw new TypeError("invalid run id");
    return runId;
  };

  return {
    get(runId = "default") {
      const key = keyFor(runId);
      if (!runs.has(key)) runs.set(key, { store: createStore() });
      return runs.get(key);
    },
    resetAll() {
      const resetRuns = runs.size;
      runs.clear();
      return resetRuns;
    },
  };
}
