/**
 * Mobile alert plumbing for journey destination warnings.
 *
 * Every capability is probed before use:
 *   - Vibration API — unsupported on iOS Safari; silently skipped, the visual
 *     banner is always the fallback.
 *   - Web Audio API — a short synthesised chime (no asset files needed) for
 *     browsers that can play sound after a user gesture.
 *   - Notifications API — permission is requested once, only when a journey
 *     starts (a user gesture), never repeatedly.
 */

export type AlertKind = 'prepare' | 'final' | 'arrived'

/** Distinct vibration pattern per alert level (ms). */
const VIBRATION_PATTERNS: Record<AlertKind, number[]> = {
  // 2 stops remaining: short double tick.
  prepare: [120, 80, 120],
  // 1 stop remaining: long buzz.
  final: [600],
  // Destination reached: celebratory triple pulse.
  arrived: [150, 90, 150, 90, 400],
}

export function vibrateSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
}

/** Fires the vibration pattern; no-ops where unsupported (e.g. iOS Safari). */
export function vibrateAlert(kind: AlertKind): void {
  if (!vibrateSupported()) return
  try {
    navigator.vibrate(VIBRATION_PATTERNS[kind])
  } catch {
    // Some browsers throw when the document isn't active — ignore.
  }
}

/* ---------- Sound ---------- */

let audioContext: AudioContext | null = null

/**
 * Plays a short synthesised chime with Web Audio. Returns false when the
 * browser cannot play sound (callers fall back to visuals only).
 */
export function playAlertSound(kind: AlertKind): boolean {
  if (typeof window === 'undefined') return false
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext
  if (!Ctor) return false

  try {
    if (!audioContext) audioContext = new Ctor()
    if (audioContext.state === 'suspended') void audioContext.resume()

    const notes =
      kind === 'arrived' ? [660, 880, 1100] : kind === 'final' ? [880, 660] : [740]

    const startAt = audioContext.currentTime
    notes.forEach((frequency, index) => {
      const oscillator = audioContext!.createOscillator()
      const gain = audioContext!.createGain()
      const begin = startAt + index * 0.18

      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, begin)
      gain.gain.exponentialRampToValueAtTime(0.25, begin + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, begin + 0.16)

      oscillator.connect(gain)
      gain.connect(audioContext!.destination)
      oscillator.start(begin)
      oscillator.stop(begin + 0.18)
    })
    return true
  } catch {
    return false
  }
}

/* ---------- Web Notifications ---------- */

let permissionRequested = false

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  if (!notificationsSupported()) return 'unsupported'
  return Notification.permission
}

/**
 * Requests notification permission at most once per session, and only when
 * called from a user gesture (journey start). Never loops on denied.
 */
export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported'
  if (Notification.permission !== 'default' || permissionRequested) {
    return Notification.permission
  }
  permissionRequested = true
  try {
    return await Notification.requestPermission()
  } catch {
    return Notification.permission
  }
}

export function showNotification(title: string, body: string): void {
  if (!notificationsSupported() || Notification.permission !== 'granted') return
  try {
    const notification = new Notification(title, {
      body,
      tag: 'ybs-journey-alert',
    })
    // Auto-close after a few seconds; the on-screen banner persists anyway.
    window.setTimeout(() => notification.close(), 8000)
  } catch {
    // Constructing a Notification can throw outside a secure context —
    // the visual banner remains the fallback.
  }
}