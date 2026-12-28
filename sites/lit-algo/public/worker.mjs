import { check } from "./rows.mjs";
self.onmessage = async ({ data }) => {
  try {
    self.postMessage(await check(data));
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
