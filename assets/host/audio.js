// Music and Web Audio sound effects for AppleGeese, driven by Blood frame metadata.

export function createAudioHost() {
  const music = new Audio(new URL('assets/audio/arcade.mp3', document.baseURI).href)
  music.loop = true
  music.volume = 0.34
  music.preload = 'none'

  let ctx = null
  let noiseBuf = null
  let soundOn = true
  let lastScreen = 0
  let lastEatSeq = 0
  let lastSfxSeq = 0
  let lastSfxKind = 0
  let initialized = false
  let bufferingStarted = false
  let disposed = false
  let sfxCount = 0
  let eatCount = 0

  function ensureCtx() {
    if (disposed) return null
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext
        if (!AC) return null
        ctx = new AC()
        noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate)
        const data = noiseBuf.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      return ctx
    } catch {
      return null
    }
  }

  function startBuffering() {
    if (bufferingStarted || disposed) return
    bufferingStarted = true
    try {
      music.preload = 'auto'
      music.load()
    } catch {}
  }

  function gainEnv(ac, dest, t0, dur, peak) {
    const g = ac.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), t0 + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    g.connect(dest)
    return g
  }

  function tone(ac, type, f0, f1, t0, dur, peak) {
    const osc = ac.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(20, f0), t0)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur)
    osc.connect(gainEnv(ac, ac.destination, t0, dur, peak))
    osc.start(t0)
    osc.stop(t0 + dur + 0.03)
  }

  function noise(ac, t0, dur, peak, type, freq, q) {
    if (!noiseBuf) return
    const src = ac.createBufferSource()
    src.buffer = noiseBuf
    const filter = ac.createBiquadFilter()
    filter.type = type
    filter.frequency.setValueAtTime(freq, t0)
    filter.Q.setValueAtTime(q, t0)
    src.connect(filter)
    filter.connect(gainEnv(ac, ac.destination, t0, dur, peak))
    src.start(t0)
    src.stop(t0 + dur + 0.03)
  }

  function honk(ac, t0, dur, fStart, fMid, fEnd, peak) {
    const dest = ac.createGain()
    const filter = ac.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(fMid * 2.8, t0)
    filter.Q.setValueAtTime(3.2, t0)
    filter.connect(gainEnv(ac, ac.destination, t0, dur, peak))
    dest.connect(filter)

    const saw = ac.createOscillator()
    saw.type = 'sawtooth'
    saw.frequency.setValueAtTime(fStart, t0)
    saw.frequency.linearRampToValueAtTime(fMid, t0 + 0.035)
    saw.frequency.linearRampToValueAtTime(fEnd, t0 + dur)
    saw.connect(dest)
    saw.start(t0)
    saw.stop(t0 + dur + 0.03)

    const sub = ac.createOscillator()
    sub.type = 'triangle'
    sub.frequency.setValueAtTime(fStart * 0.5, t0)
    sub.frequency.linearRampToValueAtTime(fEnd * 0.5, t0 + dur)
    const subGain = ac.createGain()
    subGain.gain.value = 0.45
    sub.connect(subGain)
    subGain.connect(dest)
    sub.start(t0)
    sub.stop(t0 + dur + 0.03)
  }

  function playEat() {
    const ac = ensureCtx()
    if (!ac || !soundOn) return
    const t = ac.currentTime + 0.005
    noise(ac, t, 0.1, 0.24, 'bandpass', 2150, 1.2)
    tone(ac, 'sine', 560, 980, t + 0.01, 0.11, 0.15)
    tone(ac, 'triangle', 880, 1320, t + 0.05, 0.1, 0.09)
    eatCount++
  }

  function playLaunch() {
    const ac = ensureCtx()
    if (!ac || !soundOn) return
    const t = ac.currentTime + 0.005
    noise(ac, t, 0.16, 0.12, 'lowpass', 950, 0.7)
    honk(ac, t, 0.16, 280, 360, 250, 0.17)
    honk(ac, t + 0.19, 0.2, 320, 410, 280, 0.17)
    sfxCount++
  }

  function playGameOver() {
    const ac = ensureCtx()
    if (!ac || !soundOn) return
    const t = ac.currentTime + 0.005
    honk(ac, t, 0.46, 360, 240, 120, 0.2)
    tone(ac, 'sine', 150, 48, t, 0.24, 0.2)
    sfxCount++
  }

  function playClick() {
    const ac = ensureCtx()
    if (!ac || !soundOn) return
    const t = ac.currentTime + 0.005
    tone(ac, 'sine', 640, 880, t, 0.055, 0.09)
    tone(ac, 'triangle', 1280, 1320, t, 0.04, 0.035)
    sfxCount++
  }

  function playPause() {
    const ac = ensureCtx()
    if (!ac || !soundOn) return
    const t = ac.currentTime + 0.005
    tone(ac, 'triangle', 523, 523, t, 0.075, 0.09)
    tone(ac, 'triangle', 392, 392, t + 0.085, 0.1, 0.09)
    sfxCount++
  }

  function shouldPlayMusic(screen) {
    return soundOn && (screen === 1 || screen === 2)
  }

  function tryPlayMusic(resetTime) {
    if (disposed) return
    try {
      if (resetTime) {
        try { music.currentTime = 0 } catch {}
      }
      const p = music.play()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    } catch {}
  }

  function unlock() {
    if (disposed) return
    startBuffering()
    if (soundOn) ensureCtx()
    if (shouldPlayMusic(lastScreen) && music.paused) tryPlayMusic(false)
  }

  const gesture = () => unlock()
  window.addEventListener('pointerdown', gesture, { capture: true, passive: true })
  window.addEventListener('keydown', gesture, { capture: true, passive: true })
  window.addEventListener('touchstart', gesture, { capture: true, passive: true })

  function sync(meta) {
    if (disposed || !meta || meta.screen === undefined) return
    const flags = meta.flags >>> 0
    const nextSoundOn = (flags & 4) !== 0
    const screen = meta.screen
    const eatSeq = (flags >>> 8) & 255
    const sfxSeq = (flags >>> 16) & 255
    const sfxKind = (flags >>> 24) & 255

    if (!initialized) {
      initialized = true
      soundOn = nextSoundOn
      lastScreen = screen
      lastEatSeq = eatSeq
      lastSfxSeq = sfxSeq
      lastSfxKind = sfxKind
      return
    }

    const prevSoundOn = soundOn
    const prevScreen = lastScreen
    soundOn = nextSoundOn
    lastScreen = screen

    // Start music fetching as soon as sound is enabled on a real user event, or a run begins.
    if ((screen === 1 || screen === 2) && soundOn && !bufferingStarted) startBuffering()

    // One-shot sound effects (counters let us coalesce nothing and miss nothing at 60Hz).
    if (eatSeq !== lastEatSeq) {
      lastEatSeq = eatSeq
      playEat()
    }
    if (sfxSeq !== lastSfxSeq) {
      lastSfxSeq = sfxSeq
      lastSfxKind = sfxKind
      if (sfxKind === 1) playLaunch()
      else if (sfxKind === 2) playGameOver()
      else if (sfxKind === 3) playClick()
      else if (sfxKind === 4) playPause()
    }

    if (soundOn !== prevSoundOn && !soundOn) {
      try { music.pause() } catch {}
      return
    }

    const freshRun = (screen === 1 && prevScreen !== 1)
      || (screen === 2 && (prevScreen === 0 || prevScreen === 4 || prevScreen === 5))

    if (shouldPlayMusic(screen)) {
      if (music.paused) tryPlayMusic(freshRun)
      else if (freshRun) {
        try { music.currentTime = 0 } catch {}
      }
    } else if (!music.paused) {
      try { music.pause() } catch {}
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    window.removeEventListener('pointerdown', gesture, { capture: true })
    window.removeEventListener('keydown', gesture, { capture: true })
    window.removeEventListener('touchstart', gesture, { capture: true })
    try { music.pause() } catch {}
    music.removeAttribute('src')
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {})
  }

  return {
    sync,
    unlock,
    dispose,
    debug: () => ({
      musicPlaying: !music.paused && !music.ended,
      musicTime: music.currentTime,
      musicVolume: music.volume,
      soundOn,
      ctxState: ctx ? ctx.state : 'none',
      sfxCount,
      eatCount,
    }),
  }
}
