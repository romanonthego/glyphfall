internal import NitroModules
import AVFoundation
import os

final class HybridSfx: HybridSfxSpec {
  func play(tones: [Tone]) throws {
    Mixer.shared.play(tones)
  }

  func setMuted(muted: Bool) throws {
    Mixer.shared.setMuted(muted)
  }
}

private let rate = 44100.0
private let maxVoices = 24
private let master: Float = 0.6

/// One live tone. Frequency and gain ramp exponentially, stepped by a constant factor per sample.
/// The same math as the Kotlin voice, so both platforms sound alike.
private struct Voice {
  let wave: Wave
  let length: Int
  var wait: Int
  var n = 0
  var freq: Double
  let freqStep: Double
  var gain: Double
  let gainStep: Double
  var phase = 0.0
  var held = 0.0
  var rand: UInt32

  init(_ t: Tone, seed: UInt32) {
    wave = t.wave
    length = max(1, Int(t.duration * rate))
    wait = max(0, Int(t.delay * rate))
    freq = max(t.freq, 1)
    freqStep = exp(log(max(t.freqEnd, 1) / freq) / Double(length))
    gain = max(t.gain, 0)
    gainStep = gain > 0.001 ? exp(log(0.001 / gain) / Double(length)) : 1
    rand = seed | 1
  }

  var done: Bool { n >= length }

  mutating func next() -> Float {
    if wait > 0 {
      wait -= 1
      return 0
    }
    let v: Double
    switch wave {
    case .sine: v = sin(2 * .pi * phase)
    case .square: v = phase < 0.5 ? 1 : -1
    case .sawtooth: v = 2 * phase - 1
    case .triangle: v = 4 * abs(phase - 0.5) - 1
    case .noise: v = held
    }
    // a 2 ms fade-in so tones do not click on
    let attack = n < 88 ? Double(n) / 88 : 1
    let out = v * gain * attack
    phase += freq / rate
    if phase >= 1 {
      phase -= phase.rounded(.down)
      if wave == .noise { held = noise() }
    }
    freq *= freqStep
    gain *= gainStep
    n += 1
    return Float(out)
  }

  private mutating func noise() -> Double {
    rand ^= rand << 13
    rand ^= rand >> 17
    rand ^= rand << 5
    return Double(rand & 0xffff) / 32767.5 - 1
  }
}

/// One AVAudioEngine with a source node that mixes the live voices. The render thread only
/// try-locks, so a play() in progress costs one quiet buffer, never a stall.
private final class Mixer: @unchecked Sendable {
  static let shared = Mixer()

  private var lock = os_unfair_lock()
  private var voices: [Voice] = []
  private var muted = false
  private var seed: UInt32 = 0x9e37_79b9
  private var engine: AVAudioEngine?

  func play(_ tones: [Tone]) {
    os_unfair_lock_lock(&lock)
    if muted {
      os_unfair_lock_unlock(&lock)
      return
    }
    for t in tones {
      if voices.count >= maxVoices { voices.removeFirst() }
      seed = seed &* 1_664_525 &+ 1_013_904_223
      voices.append(Voice(t, seed: seed))
    }
    os_unfair_lock_unlock(&lock)
    ensureEngine()
  }

  func setMuted(_ value: Bool) {
    os_unfair_lock_lock(&lock)
    muted = value
    if value { voices.removeAll() }
    os_unfair_lock_unlock(&lock)
  }

  private func ensureEngine() {
    if let engine, engine.isRunning { return }
    let engine = self.engine ?? makeEngine()
    self.engine = engine
    try? engine.start()
  }

  private func makeEngine() -> AVAudioEngine {
    // ambient: mixes with other audio and respects the silent switch, as a game's effects should
    try? AVAudioSession.sharedInstance().setCategory(.ambient, mode: .default)
    try? AVAudioSession.sharedInstance().setActive(true)
    let engine = AVAudioEngine()
    let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1)!
    let source = AVAudioSourceNode(format: format) { [unowned self] _, _, frameCount, bufferList in
      let buffers = UnsafeMutableAudioBufferListPointer(bufferList)
      guard let out = buffers[0].mData?.assumingMemoryBound(to: Float.self) else { return noErr }
      let frames = Int(frameCount)
      out.update(repeating: 0, count: frames)
      if os_unfair_lock_trylock(&self.lock) {
        var i = 0
        while i < self.voices.count {
          for f in 0..<frames {
            if self.voices[i].done { break }
            out[f] += self.voices[i].next()
          }
          if self.voices[i].done { self.voices.remove(at: i) } else { i += 1 }
        }
        os_unfair_lock_unlock(&self.lock)
      }
      for f in 0..<frames { out[f] = min(1, max(-1, out[f] * master)) }
      for b in buffers.dropFirst() {
        b.mData?.copyMemory(from: out, byteCount: Int(b.mDataByteSize))
      }
      return noErr
    }
    engine.attach(source)
    engine.connect(source, to: engine.mainMixerNode, format: format)
    return engine
  }
}
