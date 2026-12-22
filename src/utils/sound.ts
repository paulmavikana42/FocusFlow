/**
 * @file src/utils/sound.ts
 * @description Carillon synthétisé à la volée via Web Audio API (aucun fichier audio externe).
 * Joue un accord doux à deux notes (Do5 523.25 Hz -> Sol5 783.99 Hz) et ignore silencieusement
 * les blocages d'autoplay du navigateur.
 */

/** Joue le signal sonore de transition/fin de session Pomodoro. */
export function playNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [523.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.6);
    });

    setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 1000);
  } catch {
    // Ignore if browser audio autoplay is blocked
  }
}
