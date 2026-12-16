import { useEffect, useRef, useState } from "react";
import type { Segment } from "@/lib/listening";
export function useSegmentPlayer(id: string, piece: Segment) {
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
    audio.onpause = () => setPlaying(false);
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
  }, [piece.id, piece.endMs]);
  function stop() {
    player.current?.pause();
  }
  async function play(from = piece.startMs, to = piece.endMs) {
    const audio = player.current!;
    setPlaying(true);
    setError("");
    try {
      until.current = to;
      audio.currentTime = Math.max(0, from) / 1000;
      await audio.play();
      return true;
    } catch {
      setPlaying(false);
      setError("Playback failed. Try again.");
      return false;
    }
  }
  return { ready, playing, play, stop, error };
}
export type Player = ReturnType<typeof useSegmentPlayer>;
