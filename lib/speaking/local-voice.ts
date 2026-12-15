import { execFile } from "node:child_process";
import { promisify } from "node:util";

// Development only. Input is a static question from the app's bank.
export async function localVoice(question: string) {
  const { stdout } = await promisify(execFile)(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "flite=voice=slt:text='" + question.replaceAll("'", "’") + "'",
      "-f",
      "mp3",
      "pipe:1",
    ],
    { encoding: "buffer", timeout: 10000 },
  );
  return stdout;
}
