"use client";

import { useEffect, useRef, useState } from "react";
import { useHydrated } from "@/lib/useHydrated";

const defaultSong = { title: "basement gpt v1", url: "/basement%20gpt%20v1.mp3" };
const records = [
  { title: "Recovery by sazon", url: "/recovery.mp3" },
  { title: "Basement by sazon", url: "/basement.mp3" },
  { title: "Ghost Girl in My Room", url: "/ghostgirlinmyroom.mp3" },
];

export function MusicPlayer() {
  const hydrated = useHydrated();
  const audioRef = useRef<HTMLAudioElement>(null);
  const requestRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [song, setSong] = useState(defaultSong);
  const [error, setError] = useState("");

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      requestRef.current++;
      audio?.pause();
    };
  }, []);

  const togglePlayback = async (selection = song) => {
    const audio = audioRef.current;
    if (!audio) return;
    const request = ++requestRef.current;
    setError("");

    if (selection.url !== song.url) {
      audio.src = selection.url;
      setSong(selection);
      setPlaying(false);
    } else if (!audio.paused && !audio.error) {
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
        src={defaultSong.url}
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
        aria-label={(playing ? "Pause song" : "Play song") + ": " + song.title}
        aria-describedby={error ? "site-song-error" : undefined}
        title={(playing ? "Pause song" : "Play song") + ": " + song.title}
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
      <dialog id="ammons-records" aria-labelledby="record-heading"
        className="m-auto w-[min(92vw,24rem)] rounded-xl border border-[#896342] bg-[#291c17] p-5 text-[#f4e3c2] shadow-2xl backdrop:bg-black/65">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="record-heading" className="text-3xl">Record player</h2>
          <form method="dialog">
            <button type="submit" aria-label="Close record player" className="size-11 cursor-pointer text-2xl focus-visible:text-[#ffc47d] focus-visible:outline-none">×</button>
          </form>
        </div>
        {records.map(record => {
          const current = record.url === song.url;
          const active = current && playing;
          return (
            <button key={record.url} type="button" aria-pressed={active}
              aria-label={(active ? "Pause " : "Play ") + record.title}
              onClick={() => void togglePlayback(record)}
              className="flex min-h-16 w-full cursor-pointer items-center gap-3 border-t border-[#896342] text-left hover:text-[#ffc47d] aria-pressed:text-[#ffc47d]">
              <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full border border-[#725244] bg-[#100e0d]">
                <span className="size-4 rounded-full bg-[#ac3927] ring-2 ring-[#352b27]" />
              </span>
              {record.title}
              <span className="ml-auto text-sm">{active ? "Pause" : "Play"}</span>
            </button>
          );
        })}
        {error && <p role="alert" className="text-sm">Couldn’t play this record. Select it to retry.</p>}
      </dialog>
      {error && (
        <p id="site-song-error" role="alert"
          className="panel fixed inset-x-5 top-[5.5rem] z-50 px-4 py-3 text-sm text-bone sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+0.75rem)] sm:w-64">
          {error}
        </p>
      )}
    </div>
  );
}
