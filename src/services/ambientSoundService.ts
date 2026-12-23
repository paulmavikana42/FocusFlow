/**
 * @file src/services/ambientSoundService.ts
 * @description Moteur audio ambiant hybride basé sur de **véritables enregistrements réels**
 * (domaine public / CC0, embarqués localement dans `/public/audio/` pour un fonctionnement
 * 100 % hors-ligne sur Web, PWA et Electron).
 *
 * Architecture résiliente arrière-plan / écran verrouillé (iOS & Android) :
 * - **Flux principal natif (`<audio>` HTML5 en boucle)** : contourne la suspension agressive
 *   d'AudioContext en arrière-plan sur iOS Safari et Android Chrome.
 * - **Media Session API (`navigator.mediaSession`)** : déclare la lecture comme un média
 *   légitime avec contrôles lecture/pause sur l'écran verrouillé et la barre système.
 * - **`navigator.audioSession.type = 'playback'`** (iOS 17+) : maintient l'audio écran
 *   verrouillé et même lorsque le commutateur silencieux est activé.
 * - **Couches secondaires Web Audio API** : ajoutent la variation infinie non répétitive
 *   (crossfades equal-power, éclairs/tonnerres aléatoires, pages tournées) quand l'app
 *   est active, et se resynchronisent automatiquement au retour au premier plan.
 */

export type AmbientSoundType = 'none' | 'rain' | 'classroom' | 'library';
export type AmbientPlaybackStatus = 'idle' | 'loading' | 'playing' | 'error';

export interface AmbientPreferences {
  sound: AmbientSoundType;
  volume: number; // 0.0 -> 1.0
}

export interface RemotePlaybackHandlers {
  onPlay?: () => void;
  onPause?: () => void;
}

export const AMBIENT_OPTIONS: Array<{
  id: AmbientSoundType;
  label: string;
  description: string;
}> = [
  { id: 'none', label: 'Aucun', description: 'Silence complet' },
  {
    id: 'rain',
    label: 'Tempête',
    description: 'Grosse pluie, éclairs et tonnerre',
  },
  {
    id: 'classroom',
    label: 'Salle de classe',
    description: 'Vraies voix et murmures de classe',
  },
  {
    id: 'library',
    label: 'Bibliothèque',
    description: 'Salle de lecture et pages tournées',
  },
];

const STORAGE_KEY = 'focusflow_ambient_v1';

const DEFAULT_PREFS: AmbientPreferences = {
  sound: 'none',
  volume: 0.62,
};

function clampVolume(v: unknown): number {
  const num = Number(v);
  if (!Number.isFinite(num)) return DEFAULT_PREFS.volume;
  return Math.max(0, Math.min(1, num));
}

function isValidSound(value: unknown): value is AmbientSoundType {
  return value === 'none' || value === 'rain' || value === 'classroom' || value === 'library';
}

export function readAmbientPreferences(): AmbientPreferences {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_PREFS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<AmbientPreferences>;
    return {
      sound: isValidSound(parsed.sound) ? parsed.sound : DEFAULT_PREFS.sound,
      volume: clampVolume(parsed.volume),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function writeAmbientPreferences(prefs: AmbientPreferences): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        sound: isValidSound(prefs.sound) ? prefs.sound : 'none',
        volume: clampVolume(prefs.volume),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function assetUrl(file: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}audio/${file}`;
}

interface PrimaryTrackSpec {
  file: string;
  gain: number;
}

interface CrossfadeLayerSpec {
  file: string;
  gain: number;
  minWindowSec: number;
  maxWindowSec: number;
  crossfadeSec: number;
  drift?: {
    minGain: number;
    maxGain: number;
    minSec: number;
    maxSec: number;
  };
}

interface OneShotOverlaySpec {
  file: string;
  minGain: number;
  maxGain: number;
  fullClip?: boolean;
  minSliceSec?: number;
  maxSliceSec?: number;
  minIntervalSec: number;
  maxIntervalSec: number;
  initialDelaySec: number;
  panSpread?: number;
}

interface SoundSceneSpec {
  /** Piste continue lue par un élément `<audio>` natif pour survivre à l'arrière-plan mobile. */
  primary: PrimaryTrackSpec;
  /** Couches secondaires non répétitives pilotées par Web Audio API. */
  layers: CrossfadeLayerSpec[];
  /** Événements ponctuels (tonnerres complets ou pages tournées). */
  overlays?: OneShotOverlaySpec[];
}

const SCENE_SPECS: Record<Exclude<AmbientSoundType, 'none'>, SoundSceneSpec> = {
  rain: {
    primary: {
      file: 'storm_heavy.mp3',
      gain: 0.9,
    },
    layers: [
      {
        file: 'storm_night.mp3',
        gain: 0.72,
        minWindowSec: 20,
        maxWindowSec: 36,
        crossfadeSec: 4.5,
        drift: { minGain: 0.56, maxGain: 0.88, minSec: 5, maxSec: 11 },
      },
      {
        file: 'rain_window.mp3',
        gain: 0.36,
        minWindowSec: 16,
        maxWindowSec: 28,
        crossfadeSec: 4.0,
        drift: { minGain: 0.24, maxGain: 0.46, minSec: 5, maxSec: 10 },
      },
    ],
    overlays: [
      {
        file: 'thunder_crack.mp3',
        minGain: 0.56,
        maxGain: 0.88,
        fullClip: true,
        minIntervalSec: 14,
        maxIntervalSec: 32,
        initialDelaySec: 3.2,
        panSpread: 0.55,
      },
      {
        file: 'thunder_roll.mp3',
        minGain: 0.52,
        maxGain: 0.85,
        fullClip: true,
        minIntervalSec: 13,
        maxIntervalSec: 29,
        initialDelaySec: 9.5,
        panSpread: 0.5,
      },
      {
        file: 'thunder_distant.mp3',
        minGain: 0.48,
        maxGain: 0.8,
        fullClip: true,
        minIntervalSec: 11,
        maxIntervalSec: 25,
        initialDelaySec: 16.0,
        panSpread: 0.6,
      },
    ],
  },
  classroom: {
    primary: {
      file: 'classroom_main.mp3',
      gain: 0.68,
    },
    layers: [
      {
        file: 'classroom_murmur.mp3',
        gain: 0.58,
        minWindowSec: 16,
        maxWindowSec: 28,
        crossfadeSec: 4.0,
        drift: { minGain: 0.44, maxGain: 0.7, minSec: 6, maxSec: 12 },
      },
      {
        file: 'classroom_conv.mp3',
        gain: 0.38,
        minWindowSec: 10,
        maxWindowSec: 17,
        crossfadeSec: 3.2,
      },
    ],
  },
  library: {
    primary: {
      file: 'library_room.mp3?v=2',
      gain: 0.68,
    },
    layers: [
      {
        file: 'library_hall.mp3?v=2',
        gain: 0.94,
        minWindowSec: 15,
        maxWindowSec: 26,
        crossfadeSec: 4.0,
        drift: { minGain: 0.78, maxGain: 1.08, minSec: 6, maxSec: 13 },
      },
    ],
    overlays: [
      {
        file: 'library_pages.mp3?v=2',
        minGain: 0.22,
        maxGain: 0.38,
        minSliceSec: 1.4,
        maxSliceSec: 3.6,
        minIntervalSec: 5.0,
        maxIntervalSec: 13.5,
        initialDelaySec: 1.4,
        panSpread: 0.65,
      },
    ],
  },
};

/**
 * Programme un fondu à puissance égale (approximation sin/cos en 5 rampes linéaires)
 * totalement compatible avec Safari, iOS WebKit, Firefox et Chromium.
 */
function scheduleEqualPowerFade(
  param: AudioParam,
  startTime: number,
  duration: number,
  direction: 'in' | 'out'
): void {
  const steps = 5;
  for (let i = 0; i <= steps; i++) {
    const x = i / steps;
    const raw =
      direction === 'in'
        ? Math.sin(x * Math.PI * 0.5)
        : Math.cos(x * Math.PI * 0.5);
    const val = Math.max(0.0001, raw);
    const t = startTime + x * duration;
    if (i === 0) {
      param.setValueAtTime(val, t);
    } else {
      param.linearRampToValueAtTime(val, t);
    }
  }
}

/** Décode un fichier audio en gérant les versions Promise et callback de decodeAudioData. */
function decodeAudioCompat(ctx: AudioContext, arrayBuffer: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    try {
      const maybePromise = ctx.decodeAudioData(
        arrayBuffer,
        (decoded) => resolve(decoded),
        (err) => reject(err ?? new Error('Audio decode failed'))
      );
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve).catch(reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

interface ActiveGraph {
  type: Exclude<AmbientSoundType, 'none'>;
  bus: GainNode;
  sources: Set<AudioBufferSourceNode>;
  timers: number[];
  disposed: boolean;
}

function createStereoPannerOrFallback(ctx: AudioContext, panValue: number): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, panValue));
    return panner;
  }
  return ctx.createGain();
}

type AudioSessionNavigator = Navigator & {
  audioSession?: {
    type: string;
  };
};

class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private bgAudio: HTMLAudioElement | null = null;
  private bgAudioFile: string | null = null;
  private bgFadeTimer: number | null = null;
  private bgCurrentGain = 0;
  private bgNeedsRandomSeek = false;
  private active: ActiveGraph | null = null;
  private desiredSound: Exclude<AmbientSoundType, 'none'> | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();
  private statusListeners = new Set<(status: AmbientPlaybackStatus) => void>();
  private remoteHandlers: RemotePlaybackHandlers = {};
  private status: AmbientPlaybackStatus = 'idle';
  private startToken = 0;
  private volume = readAmbientPreferences().volume;
  private lifecycleBound = false;
  private mediaHandlersBound = false;

  private setStatus(next: AmbientPlaybackStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(next);
    }
  }

  getStatus(): AmbientPlaybackStatus {
    return this.status;
  }

  subscribeStatus(listener: (status: AmbientPlaybackStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  /** Permet de synchroniser l'UI lorsqu'un contrôle lecture/pause vient de l'écran verrouillé. */
  setRemoteHandlers(handlers: RemotePlaybackHandlers): void {
    this.remoteHandlers = handlers;
  }

  private setAudioSessionMode(mode: 'playback' | 'auto'): void {
    if (typeof navigator === 'undefined') return;
    const nav = navigator as AudioSessionNavigator;
    try {
      if (nav.audioSession && 'type' in nav.audioSession) {
        nav.audioSession.type = mode;
      }
    } catch {
      // Unsupported or restricted by browser
    }
  }

  private bindLifecycleListeners(): void {
    if (this.lifecycleBound || typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }
    this.lifecycleBound = true;

    const handleResumeCheck = () => {
      if (document.hidden || !this.desiredSound) return;

      // Relance l'élément natif si l'OS l'a mis en pause pendant une interruption
      if (this.bgAudio && this.bgAudio.paused) {
        void this.bgAudio.play().catch(() => undefined);
      }

      // Reprend le contexte Web Audio et relance les couches secondaires si suspendues/fermées
      if (!this.ctx || this.ctx.state === 'closed') {
        const sound = this.desiredSound;
        const ctx = this.ensureContext();
        if (ctx && sound) {
          this.startSecondaryLayers(sound, ctx, this.startToken);
        }
      } else if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
        if (!this.active || this.active.disposed || this.active.type !== this.desiredSound) {
          this.startSecondaryLayers(this.desiredSound, this.ctx, this.startToken);
        }
      }
    };

    document.addEventListener('visibilitychange', handleResumeCheck);
    window.addEventListener('pageshow', handleResumeCheck);
    window.addEventListener('focus', handleResumeCheck);
  }

  private ensureBgAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;

    if (!this.bgAudio) {
      const audio = new Audio();
      audio.loop = true;
      audio.preload = 'auto';
      audio.setAttribute('playsinline', '');
      audio.setAttribute('webkit-playsinline', '');
      audio.setAttribute('x-webkit-airplay', 'allow');

      audio.addEventListener('loadedmetadata', () => {
        if (this.bgNeedsRandomSeek && Number.isFinite(audio.duration) && audio.duration > 8) {
          this.bgNeedsRandomSeek = false;
          try {
            audio.currentTime = rand(0.5, audio.duration * 0.72);
          } catch {
            // Ignore seek race on streaming buffers
          }
        }
      });

      audio.addEventListener('playing', () => {
        if (this.desiredSound) {
          this.setStatus('playing');
          this.updateMediaSessionState('playing');
        }
      });

      audio.addEventListener('pause', () => {
        if (!this.desiredSound) {
          this.updateMediaSessionState('none');
        } else if (this.bgAudio && this.bgAudio.paused) {
          this.updateMediaSessionState('paused');
        }
      });

      this.bgAudio = audio;
    }

    return this.bgAudio;
  }

  private clearBgFade(): void {
    if (this.bgFadeTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgFadeTimer);
      this.bgFadeTimer = null;
    }
  }

  private getTargetBgVolume(sound: Exclude<AmbientSoundType, 'none'>): number {
    const spec = SCENE_SPECS[sound];
    return Math.max(0, Math.min(1, this.volume * spec.primary.gain));
  }

  private applyBgVolume(value: number): void {
    const audio = this.bgAudio;
    if (!audio) return;
    const clamped = Math.max(0, Math.min(1, value));
    this.bgCurrentGain = clamped;
    try {
      audio.volume = clamped;
    } catch {
      // iOS Safari exposes audio.volume as read-only (always follows hardware volume)
    }
  }

  private fadeBgVolume(target: number, durationSec: number, onDone?: () => void): void {
    this.clearBgFade();
    const audio = this.bgAudio;
    if (!audio) {
      onDone?.();
      return;
    }

    const startVal = this.bgCurrentGain;
    const totalMs = Math.max(0, Math.round(durationSec * 1000));

    // En arrière-plan les timers sont bridés : on applique immédiatement la valeur cible
    if (
      totalMs < 40 ||
      (typeof document !== 'undefined' && document.hidden) ||
      Math.abs(target - startVal) < 0.01
    ) {
      this.applyBgVolume(target);
      onDone?.();
      return;
    }

    const startedAt = Date.now();
    this.bgFadeTimer = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const ratio = Math.min(1, elapsed / totalMs);
      this.applyBgVolume(startVal + (target - startVal) * ratio);
      if (ratio >= 1) {
        this.clearBgFade();
        onDone?.();
      }
    }, 30);
  }

  private bindMediaSessionHandlers(): void {
    if (
      this.mediaHandlersBound ||
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator)
    ) {
      return;
    }
    this.mediaHandlersBound = true;
    const ms = navigator.mediaSession;

    const safeSet = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Action unsupported on this platform
      }
    };

    safeSet('play', () => {
      if (this.remoteHandlers.onPlay) {
        this.remoteHandlers.onPlay();
      } else if (this.desiredSound) {
        this.start(this.desiredSound);
      } else {
        const saved = readAmbientPreferences().sound;
        if (saved !== 'none') this.start(saved);
      }
    });

    safeSet('pause', () => {
      if (this.remoteHandlers.onPause) {
        this.remoteHandlers.onPause();
      } else {
        this.stop(0.3);
      }
    });

    safeSet('stop', () => {
      if (this.remoteHandlers.onPause) {
        this.remoteHandlers.onPause();
      } else {
        this.stop(0.2);
      }
    });

    // Retire les contrôles de saut inutiles pour garder l'écran verrouillé épuré
    safeSet('seekbackward', null);
    safeSet('seekforward', null);
    safeSet('previoustrack', null);
    safeSet('nexttrack', null);
  }

  private updateMediaSessionMetadata(sound: Exclude<AmbientSoundType, 'none'>): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const option = AMBIENT_OPTIONS.find((opt) => opt.id === sound);
    if (!option) return;

    this.bindMediaSessionHandlers();

    try {
      if (typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: option.label,
          artist: 'FocusFlow · Ambiance',
          album: 'Concentration Pomodoro',
          artwork: [
            { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          ],
        });
      }
    } catch {
      // Ignore metadata failures on older browsers
    }
  }

  private updateMediaSessionState(state: 'none' | 'paused' | 'playing'): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state;
      if (state === 'none') {
        navigator.mediaSession.metadata = null;
      }
    } catch {
      // Ignore unsupported playbackState assignment
    }
  }

  /**
   * À appeler **de façon synchrone** dans les gestes utilisateur (clic, Espace)
   * afin de déverrouiller l'AudioContext et l'élément `<audio>` sur iOS Safari et Chromium.
   */
  unlock(): void {
    this.bindLifecycleListeners();
    this.ensureBgAudio();
    this.setAudioSessionMode('playback');

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Best-effort unlock
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 3;
      this.compressor.attack.value = 0.012;
      this.compressor.release.value = 0.22;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * 1.05;

      this.masterGain.connect(this.compressor).connect(this.ctx.destination);
      this.bufferCache.clear();
      this.loadingPromises.clear();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }

    return this.ctx;
  }

  private async loadBuffer(ctx: AudioContext, file: string): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(file);
    if (cached) return cached;

    const existing = this.loadingPromises.get(file);
    if (existing) return existing;

    const promise = (async () => {
      try {
        const res = await fetch(assetUrl(file));
        if (!res.ok) {
          console.error(`[FocusFlow Audio] HTTP ${res.status} pour ${file}`);
          return null;
        }
        const arr = await res.arrayBuffer();
        const decoded = await decodeAudioCompat(ctx, arr);
        this.bufferCache.set(file, decoded);
        return decoded;
      } catch (err) {
        console.error(`[FocusFlow Audio] Échec de chargement/décodage de ${file}:`, err);
        return null;
      } finally {
        this.loadingPromises.delete(file);
      }
    })();

    this.loadingPromises.set(file, promise);
    return promise;
  }

  private scheduleTimer(graph: ActiveGraph, fn: () => void, delayMs: number): void {
    const id = window.setTimeout(() => {
      graph.timers = graph.timers.filter((t) => t !== id);
      if (graph.disposed || this.active !== graph) return;
      fn();
    }, Math.max(20, delayMs));
    graph.timers.push(id);
  }

  private startDrift(
    graph: ActiveGraph,
    ctx: AudioContext,
    param: AudioParam,
    minVal: number,
    maxVal: number,
    minSec: number,
    maxSec: number
  ): void {
    const step = () => {
      if (graph.disposed || this.active !== graph) return;
      const dur = rand(minSec, maxSec);
      const target = rand(minVal, maxVal);
      const now = ctx.currentTime;
      try {
        param.cancelScheduledValues(now);
        param.setValueAtTime(Math.max(0.0001, param.value), now);
        param.linearRampToValueAtTime(target, now + dur);
      } catch {
        // Ignore ramp race
      }
      this.scheduleTimer(graph, step, dur * 1000);
    };
    step();
  }

  /**
   * Lance une couche audio réelle infinie sans boucle prévisible :
   * enchaîne des fenêtres temporelles aléatoires avec fondu croisé à puissance égale.
   */
  private startCrossfadeLayer(
    graph: ActiveGraph,
    ctx: AudioContext,
    buffer: AudioBuffer,
    spec: CrossfadeLayerSpec
  ): void {
    const duration = buffer.duration;
    if (duration < 2) return;

    const layerGain = ctx.createGain();
    layerGain.gain.value = spec.gain;
    layerGain.connect(graph.bus);

    if (spec.drift) {
      this.startDrift(
        graph,
        ctx,
        layerGain.gain,
        spec.drift.minGain,
        spec.drift.maxGain,
        spec.drift.minSec,
        spec.drift.maxSec
      );
    }

    const fadeSec = Math.min(spec.crossfadeSec, duration * 0.25);
    const maxStartableWin = Math.max(fadeSec + 2, duration - 1);
    let lastOffset = -999;

    const playNextSegment = (isFirst: boolean) => {
      if (graph.disposed || this.active !== graph) return;

      const winSec = Math.min(
        maxStartableWin,
        rand(spec.minWindowSec, spec.maxWindowSec)
      );
      const maxOffset = Math.max(0.1, duration - winSec - 0.15);

      let offset = rand(0, maxOffset);
      for (let attempt = 0; attempt < 6; attempt++) {
        if (Math.abs(offset - lastOffset) >= Math.min(6, maxOffset * 0.35)) break;
        offset = rand(0, maxOffset);
      }
      lastOffset = offset;

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const segGain = ctx.createGain();
      const now = ctx.currentTime + 0.01;

      const actualInFade = isFirst ? 0.35 : fadeSec;
      const fadeOutStart = now + Math.max(actualInFade + 0.5, winSec - fadeSec);

      scheduleEqualPowerFade(segGain.gain, now, actualInFade, 'in');
      scheduleEqualPowerFade(segGain.gain, fadeOutStart, fadeSec, 'out');

      src.connect(segGain).connect(layerGain);
      graph.sources.add(src);
      src.onended = () => {
        graph.sources.delete(src);
        try {
          src.disconnect();
          segGain.disconnect();
        } catch {
          // Ignore teardown race
        }
      };

      src.start(now, offset, winSec + 0.15);

      const nextDelayMs = Math.max(500, (fadeOutStart - now) * 1000);
      this.scheduleTimer(graph, () => playNextSegment(false), nextDelayMs);
    };

    playNextSegment(true);
  }

  /** Déclenche ponctuellement des extraits réels (tonnerre complet ou pages tournées). */
  private startOneShotOverlay(
    graph: ActiveGraph,
    ctx: AudioContext,
    buffer: AudioBuffer,
    spec: OneShotOverlaySpec
  ): void {
    const duration = buffer.duration;
    if (duration < 0.8) return;

    const trigger = () => {
      if (graph.disposed || this.active !== graph) return;

      const sliceSec = spec.fullClip
        ? duration
        : Math.min(
            duration - 0.1,
            rand(spec.minSliceSec ?? 1.4, spec.maxSliceSec ?? 3.4)
          );
      const offset = spec.fullClip
        ? 0
        : rand(0, Math.max(0.05, duration - sliceSec - 0.05));
      const now = ctx.currentTime + 0.01;
      const peak = rand(spec.minGain, spec.maxGain);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      if (spec.fullClip) {
        g.gain.linearRampToValueAtTime(peak, now + 0.35);
        g.gain.setValueAtTime(peak, now + Math.max(0.5, sliceSec - 2.2));
        g.gain.linearRampToValueAtTime(0.0001, now + sliceSec);
      } else {
        g.gain.linearRampToValueAtTime(peak, now + 0.18);
        g.gain.setValueAtTime(peak, now + Math.max(0.2, sliceSec - 0.3));
        g.gain.linearRampToValueAtTime(0.0001, now + sliceSec);
      }

      const spread = spec.panSpread ?? 0.65;
      const pan = createStereoPannerOrFallback(ctx, rand(-spread, spread));
      src.connect(g).connect(pan).connect(graph.bus);

      graph.sources.add(src);
      src.onended = () => {
        graph.sources.delete(src);
        try {
          src.disconnect();
          g.disconnect();
          pan.disconnect();
        } catch {
          // Ignore teardown race
        }
      };

      src.start(now, offset, sliceSec + (spec.fullClip ? 0 : 0.05));

      const nextMs = (sliceSec * 0.4 + rand(spec.minIntervalSec, spec.maxIntervalSec)) * 1000;
      this.scheduleTimer(graph, trigger, nextMs);
    };

    this.scheduleTimer(graph, trigger, spec.initialDelaySec * 1000);
  }

  private disposeGraph(graph: ActiveGraph, fadeSec = 0.5): void {
    if (graph.disposed) return;
    graph.disposed = true;
    for (const id of graph.timers) {
      window.clearTimeout(id);
    }
    graph.timers = [];

    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed') return;

    const now = ctx.currentTime;
    try {
      graph.bus.gain.cancelScheduledValues(now);
      graph.bus.gain.setValueAtTime(Math.max(0.0001, graph.bus.gain.value), now);
      graph.bus.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
    } catch {
      // Ignore teardown race
    }

    window.setTimeout(() => {
      for (const src of graph.sources) {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // Already stopped
        }
      }
      graph.sources.clear();
      try {
        graph.bus.disconnect();
      } catch {
        // Already disconnected
      }
    }, Math.ceil((fadeSec + 0.14) * 1000));
  }

  private startSecondaryLayers(
    sound: Exclude<AmbientSoundType, 'none'>,
    ctx: AudioContext,
    token: number,
    onAllFailed?: () => void
  ): void {
    const spec = SCENE_SPECS[sound];

    if (this.active) {
      this.disposeGraph(this.active, 0.35);
      this.active = null;
    }

    void (async () => {
      try {
        const layerBuffers = await Promise.all(
          spec.layers.map((layer) => this.loadBuffer(ctx, layer.file))
        );
        const overlayBuffers = spec.overlays
          ? await Promise.all(spec.overlays.map((ov) => this.loadBuffer(ctx, ov.file)))
          : [];

        if (
          token !== this.startToken ||
          this.desiredSound !== sound ||
          !this.ctx ||
          !this.masterGain ||
          this.ctx.state === 'closed'
        ) {
          return;
        }

        if (this.ctx.state === 'suspended') {
          await this.ctx.resume().catch(() => undefined);
        }

        const bus = this.ctx.createGain();
        const now = this.ctx.currentTime;
        bus.gain.setValueAtTime(0.0001, now);
        bus.connect(this.masterGain);

        const graph: ActiveGraph = {
          type: sound,
          bus,
          sources: new Set(),
          timers: [],
          disposed: false,
        };
        this.active = graph;

        let loadedCount = 0;
        spec.layers.forEach((layer, idx) => {
          const buf = layerBuffers[idx];
          if (buf) {
            loadedCount += 1;
            this.startCrossfadeLayer(graph, this.ctx!, buf, layer);
          }
        });

        if (spec.overlays) {
          spec.overlays.forEach((ov, idx) => {
            const buf = overlayBuffers[idx];
            if (buf) {
              loadedCount += 1;
              this.startOneShotOverlay(graph, this.ctx!, buf, ov);
            }
          });
        }

        if (loadedCount === 0) {
          this.disposeGraph(graph, 0.1);
          this.active = null;
          onAllFailed?.();
          return;
        }

        bus.gain.linearRampToValueAtTime(1.0, this.ctx.currentTime + 0.55);
      } catch (err) {
        console.error('[FocusFlow Audio] Impossible de charger les couches secondaires:', err);
        onAllFailed?.();
      }
    })();
  }

  /** Définit le volume global avec lissage pour éviter tout crépitement. */
  setVolume(volume: number): void {
    this.volume = clampVolume(volume);
    if (this.desiredSound) {
      this.clearBgFade();
      this.applyBgVolume(this.getTargetBgVolume(this.desiredSound));
    }
    if (this.ctx && this.masterGain && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.volume * 1.05, now, 0.05);
    }
  }

  /**
   * Lance l'ambiance hybride :
   * 1. Démarre immédiatement l'élément `<audio>` natif (arrière-plan & écran verrouillé).
   * 2. Configure Media Session & AudioSession (`playback`).
   * 3. Superpose les couches non répétitives Web Audio API.
   */
  start(sound: AmbientSoundType): void {
    if (sound === 'none') {
      this.stop();
      return;
    }

    this.bindLifecycleListeners();
    this.setAudioSessionMode('playback');

    const alreadyActiveSame =
      this.desiredSound === sound &&
      this.bgAudio &&
      !this.bgAudio.paused &&
      this.bgAudioFile === SCENE_SPECS[sound].primary.file;

    if (alreadyActiveSame) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      this.setStatus('playing');
      return;
    }

    const token = ++this.startToken;
    this.desiredSound = sound;
    const spec = SCENE_SPECS[sound];

    this.setStatus('loading');
    this.updateMediaSessionMetadata(sound);

    let bgStarted = false;
    let bgFailed = false;
    let secondaryFailed = false;

    const maybeReportError = () => {
      if (token !== this.startToken) return;
      if (!bgStarted && bgFailed && secondaryFailed) {
        this.setStatus('error');
      }
    };

    // 1. Piste principale HTML5 (<audio>) pour persister en arrière-plan / écran verrouillé
    const audio = this.ensureBgAudio();
    if (audio) {
      this.clearBgFade();
      const targetGain = this.getTargetBgVolume(sound);
      const needsNewSrc = this.bgAudioFile !== spec.primary.file;

      if (needsNewSrc) {
        this.bgAudioFile = spec.primary.file;
        this.bgNeedsRandomSeek = true;
        audio.src = assetUrl(spec.primary.file);
      }

      this.applyBgVolume(Math.min(0.01, targetGain));
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (token !== this.startToken || this.desiredSound !== sound) {
              audio.pause();
              return;
            }
            bgStarted = true;
            this.fadeBgVolume(targetGain, 0.55);
            this.updateMediaSessionState('playing');
            this.setStatus('playing');
          })
          .catch((err) => {
            console.warn('[FocusFlow Audio] Lecture <audio> bloquée ou échouée:', err);
            bgFailed = true;
            maybeReportError();
          });
      } else {
        bgStarted = true;
        this.fadeBgVolume(targetGain, 0.55);
        this.updateMediaSessionState('playing');
        this.setStatus('playing');
      }
    } else {
      bgFailed = true;
    }

    // 2. Couches secondaires Web Audio API (variation infinie quand l'app est active)
    const ctx = this.ensureContext();
    if (ctx && this.masterGain) {
      this.startSecondaryLayers(sound, ctx, token, () => {
        secondaryFailed = true;
        maybeReportError();
      });
    } else {
      secondaryFailed = true;
      maybeReportError();
    }
  }

  /** Coupe proprement le flux `<audio>` natif, la Media Session et les couches Web Audio. */
  stop(fadeSec = 0.5): void {
    this.startToken += 1;
    this.desiredSound = null;

    if (this.active) {
      const prev = this.active;
      this.active = null;
      this.disposeGraph(prev, fadeSec);
    }

    const audio = this.bgAudio;
    if (audio && !audio.paused) {
      this.fadeBgVolume(0, Math.min(fadeSec, 0.45), () => {
        if (!this.desiredSound) {
          audio.pause();
        }
      });
    } else {
      this.clearBgFade();
    }

    this.updateMediaSessionState('none');
    this.setAudioSessionMode('auto');
    this.setStatus('idle');
  }
}

export const ambientSoundService = new AmbientSoundEngine();
