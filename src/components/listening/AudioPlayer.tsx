"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";

/**
 * Audio scaffolding.
 *
 * The published starter content has no audio assets yet (`audioObjectKey` is
 * null), so the honest state is an explicit "coming soon" card — never a fake
 * player. When both a storage key and a resolved URL exist, the full player
 * (play/pause, speed, progress) is enabled.
 */

interface AudioPlayerProps {
  audioObjectKey: string | null;
  /** Signed/derived URL. Resolution is a later content follow-up. */
  audioUrl?: string | null;
  title?: string;
}

const SPEEDS = [0.75, 1, 1.25] as const;
type PlaybackSpeed = (typeof SPEEDS)[number];

export function AudioPlayer({ audioObjectKey, audioUrl, title }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const playable = Boolean(audioObjectKey && audioUrl);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.playbackRate = speed;
  }, [speed]);

  if (!playable) {
    const missingAsset = !audioObjectKey;
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-5">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)]">
            <VolumeX className="h-5 w-5 text-[var(--text-secondary)]" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold">
              {missingAsset
                ? "Audio coming soon for this test"
                : "Audio is being prepared for this test"}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
              {missingAsset
                ? "This test is published without audio. You can still practise the questions; the French transcript appears after you check each answer."
                : "The recording is not available yet. You can still practise the questions; the French transcript appears after you check each answer."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const progress = duration > 0 ? Math.round((currentTime / duration) * 100) : 0;

  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            const audio = audioRef.current;
            if (!audio) return;
            if (audio.paused) {
              void audio.play();
            } else {
              audio.pause();
            }
          }}
          aria-pressed={isPlaying}
          aria-label={isPlaying ? "Pause audio" : "Play audio"}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-sky-500/10 text-sky-400 transition hover:bg-sky-500/20"
        >
          {isPlaying ? (
            <Pause className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Play className="h-5 w-5" aria-hidden="true" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          {title ? (
            <p className="truncate text-sm font-medium">{title}</p>
          ) : null}
          <div
            role="progressbar"
            aria-label="Audio progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]"
          >
            <div
              className="h-full rounded-full bg-sky-400 transition-[width]"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <span className="font-mono text-xs text-[var(--text-secondary)]">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
        <Volume2 className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
        <fieldset className="flex items-center gap-1">
          <legend className="sr-only">Playback speed</legend>
          {SPEEDS.map((value) => (
            <label
              key={value}
              className={`cursor-pointer rounded-lg px-2.5 py-1 font-mono text-xs transition ${
                speed === value
                  ? "bg-sky-500/15 text-sky-400"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <input
                type="radio"
                name="playback-speed"
                value={value}
                checked={speed === value}
                onChange={() => setSpeed(value)}
                className="sr-only"
              />
              {value}×
            </label>
          ))}
        </fieldset>
      </div>

      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        preload="metadata"
        className="sr-only"
      />
    </div>
  );
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}
