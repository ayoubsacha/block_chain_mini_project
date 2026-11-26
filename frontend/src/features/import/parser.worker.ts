import { parseImport } from "./validation";

self.addEventListener("message", (event: MessageEvent<{ bytes: ArrayBuffer; name: string; timestamp: number }>) => {
  try {
    const { bytes, name, timestamp } = event.data;
    self.postMessage({ rows: parseImport(bytes, name, timestamp) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Lecture du fichier impossible." });
  }
});
