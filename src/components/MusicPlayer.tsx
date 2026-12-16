"use client";

import { useEffect, useRef, useState } from "react";
import { useHydrated } from "@/lib/useHydrated";

const songUrl = "/Gary%20Ghosts%20-%20LastTrain.mp3";

export function MusicPlayer() {
  const hydrated = useHydrated();
  const audioRef = useRef<HTMLAudioElement>(null);
  const requestRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      requestRef.current++;
      audio?.pause();
    };
  }, []);

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    const request = ++requestRef.current;
    setError("");

    if (!audio.paused && !audio.error) {
      audio.pause();
      return;
    }

    try {
      if (audio.error) audio.load();
      // Start directly from the click so browsers retain the user gesture.
      await audio.play();
    } catch (cause) {
      if (requestRef.current !== request || (cause instanceof Error && cause.name === "AbortError")) return;
      setPlaying(false);
      setError("Could not play the song. Use the music icon to try again.");
    }
  };

  return (
    <div className="relative">
      <audio
        ref={audioRef}
        src={songUrl}
        preload="none"
        loop
        onPlay={() => { setPlaying(true); setError(""); }}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          setPlaying(false);
          setError("Could not load the song. Use the music icon to try again.");
        }}
      />
      <button
        type="button"
        onClick={() => void togglePlayback()}
        disabled={!hydrated}
        aria-pressed={playing}
        aria-label={(playing ? "Pause song" : "Play song") + ": Gary Ghosts - LastTrain"}
        aria-describedby={error ? "site-song-error" : undefined}
        title={(playing ? "Pause song" : "Play song") + ": Gary Ghosts - LastTrain"}
        className="flex h-11 w-11 shrink-0 items-center justify-center text-bone transition-colors hover:text-wisp"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          {playing ? (
            <path d="M8 5v14M16 5v14" />
          ) : (
            <>
              <path d="M9 18V5l12-2v13" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </>
          )}
        </svg>
      </button>
      {error && (
        <p id="site-song-error" role="alert"
          className="panel fixed inset-x-5 top-[5.5rem] z-50 px-4 py-3 text-sm text-bone sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+0.75rem)] sm:w-64">
          {error}
        </p>
      )}
    </div>
  );
}
