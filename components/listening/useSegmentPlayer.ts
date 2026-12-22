import { useEffect, useRef, useState } from "react";
import type { Segment } from "@/lib/listening";
// Padding around each sentence, in milliseconds.
const LEAD_MS = 100,
  TAIL_MS = 50;
export function useSegmentPlayer(id: string, piece: Segment) {
  const player = useRef<HTMLAudioElement | null>(null);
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
          audio.onloadedmetadata = () => {
            if (!controller.signal.aborted) setReady(true);
          };
          audio.src = URL.createObjectURL(blob);
          audio.load();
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
      if (!audio.paused && audio.currentTime * 1000 >= piece.endMs + TAIL_MS)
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
  async function play() {
    const audio = player.current!;
    setPlaying(true);
    setError("");
    try {
      const from = Math.max(0, piece.startMs - LEAD_MS) / 1000;
      audio.currentTime = from;
      await audio.play();
      // Playback can start and stop at once without any error, for example
      // when the seek was ignored or the device is muted. Say so instead of
      // staying silent.
      await new Promise((r) => setTimeout(r, 400));
      if (
        player.current === audio &&
        audio.paused &&
        audio.currentTime <= from + 0.05
      ) {
        setPlaying(false);
        setError(
          "No sound was played. Check the volume, the silent switch and whether this tab is muted.",
        );
        return false;
      }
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
