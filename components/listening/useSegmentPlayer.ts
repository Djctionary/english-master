import { useEffect, useRef, useState } from "react";
import type { Segment } from "@/lib/listening";
// Most silence borrowed before and after each sentence, in milliseconds.
export const LEAD_MS = 100,
  TAIL_MS = 50;
export function playbackRange(pieces: Segment[], index: number) {
  const { startMs, endMs } = pieces[index];
  const previous = pieces[index - 1]?.endMs ?? 0;
  const next = pieces[index + 1]?.startMs ?? Infinity;
  // Only borrow silence, never trim overlapping speech.
  return [
    startMs - Math.min(LEAD_MS, Math.max(0, startMs - previous)),
    endMs + Math.min(TAIL_MS, Math.max(0, next - endMs)),
  ] as const;
}
export function useSegmentPlayer(id: string, pieces: Segment[], index: number) {
  const [start, end] = playbackRange(pieces, index);
  const request = useRef(0);
  const player = useRef<HTMLAudioElement | null>(null);
  const until = useRef(0);
  const [ready, setReady] = useState(false),
    [playing, setPlaying] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const audio = new Audio(),
      controller = new AbortController();
    player.current = audio;
    audio.preload = "auto";
    audio.onerror = () =>
      setError("This browser cannot play the clip. Try MP3.");
    audio.onpause = () => {
      if (audio.paused) setPlaying(false);
    };
    audio.onended = () => setPlaying(false);
    fetch("/api/listening/sessions/" + id + "/audio", {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const blob = await res.blob();
        if (!controller.signal.aborted) {
          audio.src = URL.createObjectURL(blob);
          audio.load();
          setReady(true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not load audio. Reopen this session.");
      });
    return () => {
      controller.abort();
      audio.pause();
      URL.revokeObjectURL(audio.src);
      player.current = null;
    };
  }, [id]);
  useEffect(() => {
    const audio = player.current!;
    const timer = setInterval(() => {
      if (!audio.paused && audio.currentTime * 1000 >= until.current)
        audio.pause();
    }, 25);
    return () => {
      clearInterval(timer);
      audio.pause();
    };
  }, [id]);
  function stop() {
    request.current++;
    player.current?.pause();
    setPlaying(false);
  }
  async function play(from = start, to = end) {
    const token = ++request.current;
    const audio = player.current!;
    setPlaying(true);
    setError("");
    try {
      until.current = to;
      audio.currentTime = Math.max(0, from) / 1000;
      await audio.play();
      return true;
    } catch {
      if (request.current !== token) return false;
      setPlaying(false);
      setError("Playback failed. Try again.");
      return false;
    }
  }
  return { ready, playing, play, stop, error };
}
export type Player = ReturnType<typeof useSegmentPlayer>;
