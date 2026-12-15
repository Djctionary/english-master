import { execFile } from "node:child_process";
import type { Word } from "./segment";

export function localTranscription(python: string, audio: Buffer) {
  return new Promise<{ text: string; words: Word[] }>((resolve, reject) => {
    const child = execFile(
      python,
      ["scripts/local-stt.py"],
      {
        timeout: 120_000,
        env: {
          NODE_ENV: process.env.NODE_ENV,
          HOME: process.env.HOME,
          PATH: process.env.PATH,
          LD_LIBRARY_PATH:
            process.env.LOCAL_STT_LIBRARIES || process.env.LD_LIBRARY_PATH,
        },
      },
      (error, output) => {
        if (error) return reject(new Error("Local transcription failed"));
        try {
          resolve(JSON.parse(output));
        } catch {
          reject(new Error("Invalid local transcription"));
        }
      },
    );
    child.stdin?.on("error", reject);
    child.stdin?.end(audio);
  });
}
