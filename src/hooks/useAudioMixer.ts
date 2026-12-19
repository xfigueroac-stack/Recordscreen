import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioConfig } from '../types/studio';

function computeRmsLevel(analyser: AnalyserNode, buffer: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buffer);
  let sumSq = 0;
  for (let i = 0; i < buffer.length; i++) {
    const normalized = (buffer[i] - 128) / 128;
    sumSq += normalized * normalized;
  }
  const rms = Math.sqrt(sumSq / buffer.length);
  return Math.min(1, rms * 2.6);
}

export function useAudioMixer(
  micStream: MediaStream | null,
  screenStream: MediaStream | null,
  config: AudioConfig
) {
  const [micLevel, setMicLevel] = useState(0);
  const [systemLevel, setSystemLevel] = useState(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const destinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);

  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micGainRef = useRef<GainNode | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);

  const sysSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const sysGainRef = useRef<GainNode | null>(null);
  const sysAnalyserRef = useRef<AnalyserNode | null>(null);

  const hasSystemAudioTrack = Boolean(screenStream && screenStream.getAudioTracks().length > 0);
  const hasMicAudioTrack = Boolean(micStream && micStream.getAudioTracks().length > 0);

  const ensureContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const dest = ctx.createMediaStreamDestination();
      audioCtxRef.current = ctx;
      destinationRef.current = dest;
    }
    return audioCtxRef.current;
  }, []);

  // Wire mic stream into audio graph
  useEffect(() => {
    if (micSourceRef.current) {
      try { micSourceRef.current.disconnect(); } catch { /* noop */ }
      micSourceRef.current = null;
    }
    if (micGainRef.current) {
      try { micGainRef.current.disconnect(); } catch { /* noop */ }
      micGainRef.current = null;
    }
    if (micAnalyserRef.current) {
      try { micAnalyserRef.current.disconnect(); } catch { /* noop */ }
      micAnalyserRef.current = null;
    }

    if (!micStream || micStream.getAudioTracks().length === 0) {
      setMicLevel(0);
      return;
    }

    const ctx = ensureContext();
    const dest = destinationRef.current;
    if (!ctx || !dest) return;

    try {
      const source = ctx.createMediaStreamSource(micStream);
      const gain = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      gain.gain.value = config.micEnabled ? config.micVolume : 0;

      source.connect(gain);
      gain.connect(analyser);
      gain.connect(dest);

      micSourceRef.current = source;
      micGainRef.current = gain;
      micAnalyserRef.current = analyser;
    } catch {
      // Ignore graph errors on stale tracks
    }
  }, [micStream, ensureContext]);

  // Wire system audio stream into audio graph
  useEffect(() => {
    if (sysSourceRef.current) {
      try { sysSourceRef.current.disconnect(); } catch { /* noop */ }
      sysSourceRef.current = null;
    }
    if (sysGainRef.current) {
      try { sysGainRef.current.disconnect(); } catch { /* noop */ }
      sysGainRef.current = null;
    }
    if (sysAnalyserRef.current) {
      try { sysAnalyserRef.current.disconnect(); } catch { /* noop */ }
      sysAnalyserRef.current = null;
    }

    if (!screenStream || screenStream.getAudioTracks().length === 0) {
      setSystemLevel(0);
      return;
    }

    const ctx = ensureContext();
    const dest = destinationRef.current;
    if (!ctx || !dest) return;

    try {
      const audioOnlyStream = new MediaStream(screenStream.getAudioTracks());
      const source = ctx.createMediaStreamSource(audioOnlyStream);
      const gain = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      gain.gain.value = config.systemEnabled ? config.systemVolume : 0;

      source.connect(gain);
      gain.connect(analyser);
      gain.connect(dest);

      sysSourceRef.current = source;
      sysGainRef.current = gain;
      sysAnalyserRef.current = analyser;
    } catch {
      // Ignore graph errors on stale tracks
    }
  }, [screenStream, ensureContext]);

  // Smoothly update gains when toggles or sliders change
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (micGainRef.current && ctx) {
      const target = config.micEnabled ? config.micVolume : 0;
      micGainRef.current.gain.setTargetAtTime(target, ctx.currentTime, 0.02);
    }
    if (sysGainRef.current && ctx) {
      const target = config.systemEnabled ? config.systemVolume : 0;
      sysGainRef.current.gain.setTargetAtTime(target, ctx.currentTime, 0.02);
    }
  }, [config.micEnabled, config.micVolume, config.systemEnabled, config.systemVolume]);

  // Real-time VU meter loop
  useEffect(() => {
    if (!hasMicAudioTrack && !hasSystemAudioTrack) {
      setMicLevel(0);
      setSystemLevel(0);
      return;
    }

    const micBuf = new Uint8Array(new ArrayBuffer(256));
    const sysBuf = new Uint8Array(new ArrayBuffer(256));
    let rafId = 0;
    let lastUpdate = 0;

    const tick = (now: number) => {
      if (now - lastUpdate >= 45) {
        lastUpdate = now;
        if (micAnalyserRef.current && config.micEnabled) {
          setMicLevel(computeRmsLevel(micAnalyserRef.current, micBuf));
        } else {
          setMicLevel(0);
        }
        if (sysAnalyserRef.current && config.systemEnabled) {
          setSystemLevel(computeRmsLevel(sysAnalyserRef.current, sysBuf));
        } else {
          setSystemLevel(0);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hasMicAudioTrack, hasSystemAudioTrack, config.micEnabled, config.systemEnabled]);

  const resumeContext = useCallback(async () => {
    const ctx = ensureContext();
    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore autoplay restriction
      }
    }
  }, [ensureContext]);

  const getMixedAudioTrack = useCallback((): MediaStreamTrack | null => {
    const anyActive =
      (hasMicAudioTrack && config.micEnabled) || (hasSystemAudioTrack && config.systemEnabled);
    if (!anyActive) return null;
    const dest = destinationRef.current;
    if (!dest) return null;
    return dest.stream.getAudioTracks()[0] || null;
  }, [hasMicAudioTrack, hasSystemAudioTrack, config.micEnabled, config.systemEnabled]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  return {
    micLevel,
    systemLevel,
    hasMicAudioTrack,
    hasSystemAudioTrack,
    resumeContext,
    getMixedAudioTrack,
  };
}
