package com.margelo.nitro.app.sfx

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Process
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.sin

class HybridSfx : HybridSfxSpec() {
  override fun play(tones: Array<Tone>) = Mixer.play(tones)

  override fun setMuted(muted: Boolean) = Mixer.setMuted(muted)

  companion object : HybridSfxSpec.Companion {
    override fun constructor() = HybridSfx()
  }
}

private const val RATE = 44100
private const val MAX_VOICES = 24
private const val CHUNK = 256
private const val MASTER = 0.6f

/** One live tone. Frequency and gain ramp exponentially, stepped by a constant factor per sample. */
private class Voice(t: Tone, seed: Int) {
  private val wave = t.wave
  private val length = max(1, (t.duration * RATE).toInt())
  var wait = max(0, (t.delay * RATE).toInt())
  private var n = 0
  private var freq = max(t.freq, 1.0)
  private val freqStep = exp(ln(max(t.freqEnd, 1.0) / freq) / length)
  private var gain = max(t.gain, 0.0)
  private val gainStep = if (gain > 0.001) exp(ln(0.001 / gain) / length) else 1.0
  private var phase = 0.0
  private var held = 0.0
  private var rand = seed or 1

  val done get() = n >= length

  fun next(): Float {
    if (wait > 0) {
      wait--
      return 0f
    }
    val v = when (wave) {
      Wave.SINE -> sin(2 * PI * phase)
      Wave.SQUARE -> if (phase < 0.5) 1.0 else -1.0
      Wave.SAWTOOTH -> 2 * phase - 1
      Wave.TRIANGLE -> 4 * abs(phase - 0.5) - 1
      Wave.NOISE -> held
    }
    // a 2 ms fade-in so tones do not click on
    val attack = if (n < 88) n / 88.0 else 1.0
    val out = v * gain * attack
    phase += freq / RATE
    if (phase >= 1) {
      phase -= phase.toInt()
      if (wave == Wave.NOISE) held = noise()
    }
    freq *= freqStep
    gain *= gainStep
    n++
    return out.toFloat()
  }

  private fun noise(): Double {
    rand = rand xor (rand shl 13)
    rand = rand xor (rand ushr 17)
    rand = rand xor (rand shl 5)
    return (rand and 0xffff) / 32767.5 - 1
  }
}

/** One AudioTrack fed by a mixing thread, which parks itself after a second of silence. */
private object Mixer {
  private val lock = Object()
  private val voices = ArrayList<Voice>()
  private var muted = false
  private var thread: Thread? = null
  private var seed = 0x9e3779b9.toInt()

  fun play(tones: Array<Tone>) {
    synchronized(lock) {
      if (muted) return
      for (t in tones) {
        if (voices.size >= MAX_VOICES) voices.removeAt(0)
        seed = seed * 1664525 + 1013904223
        voices.add(Voice(t, seed))
      }
      if (thread == null) thread = Thread(::run, "glyphfall-sfx").apply { isDaemon = true; start() }
      lock.notifyAll()
    }
  }

  fun setMuted(value: Boolean) {
    synchronized(lock) {
      muted = value
      if (value) voices.clear()
    }
  }

  private fun run() {
    Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)
    val min = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT)
    val track = AudioTrack.Builder()
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_GAME)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build(),
      )
      .setAudioFormat(
        AudioFormat.Builder()
          .setSampleRate(RATE)
          .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
          .setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
          .build(),
      )
      .setBufferSizeInBytes(max(min, CHUNK * 4 * 2))
      .setTransferMode(AudioTrack.MODE_STREAM)
      .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
      .build()
    track.play()
    val buf = FloatArray(CHUNK)
    var silent = 0
    while (true) {
      synchronized(lock) {
        if (voices.isEmpty()) {
          if (silent > RATE) {
            track.pause()
            while (voices.isEmpty()) lock.wait()
            track.play()
            silent = 0
          }
        }
        buf.fill(0f)
        if (voices.isEmpty()) silent += CHUNK else silent = 0
        val it = voices.iterator()
        while (it.hasNext()) {
          val v = it.next()
          for (i in 0 until CHUNK) {
            if (v.done) break
            buf[i] += v.next()
          }
          if (v.done) it.remove()
        }
      }
      for (i in 0 until CHUNK) buf[i] = (buf[i] * MASTER).coerceIn(-1f, 1f)
      track.write(buf, 0, CHUNK, AudioTrack.WRITE_BLOCKING)
    }
  }
}
