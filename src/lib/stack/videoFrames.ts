/**
 * Video bildgenau in Einzelbilder zerlegen (#41): mp4box.js liest MP4/MOV
 * (Container), WebCodecs `VideoDecoder` dekodiert. Nur im Browser (Chrome,
 * Edge). Jedes Bild wird nur im Speicher gehalten und nach dem Rückruf sofort
 * freigegeben; abgelegt wird später nur der Ausschnitt.
 */
import { createFile, DataStream, Endianness, MP4BoxBuffer, type Sample } from 'mp4box'

export type VideoOpenError =
  /** Browser ohne WebCodecs (Firefox älter, Safari älter). */
  | 'no-webcodecs'
  /** Kein MP4/MOV oder keine Videospur (z. B. WebM, AVI). */
  | 'container'
  /** Codec im Browser nicht dekodierbar. */
  | 'codec'

export class VideoOpenFailure extends Error {
  constructor(readonly reason: VideoOpenError) {
    super(reason)
  }
}

export interface VideoInfo {
  width: number
  height: number
  /** Bilder in Anzeige-Reihenfolge. */
  frameCount: number
  /** Dauer in Sekunden. */
  duration: number
  /** Bilder je Sekunde (gemittelt). */
  fps: number
}

/** Dateien, die der Browser hier sicher nicht lesen kann (Hinweis „als MP4 exportieren“). */
export function isUnsupportedVideoName(name: string): boolean {
  return /\.(webm|avi|mkv|wmv|flv|mpg|mpeg)$/i.test(name)
}

interface Frame {
  /** Index in Dekodier-Reihenfolge. */
  decodeIndex: number
  sample: Sample
  /** Zeitstempel in µs (wie EncodedVideoChunk / VideoFrame). */
  ts: number
}

/** Geöffnetes Video: Bilder in Anzeige-Reihenfolge abrufbar. */
export class VideoFrameSource {
  private constructor(
    readonly info: VideoInfo,
    private readonly config: VideoDecoderConfig,
    /** Samples in Dekodier-Reihenfolge. */
    private readonly samples: Sample[],
    /** Bilder in Anzeige-Reihenfolge. */
    private readonly frames: Frame[],
  ) {}

  static async open(file: Blob): Promise<VideoFrameSource> {
    if (typeof VideoDecoder === 'undefined' || typeof EncodedVideoChunk === 'undefined') {
      throw new VideoOpenFailure('no-webcodecs')
    }
    const buffer = await file.arrayBuffer()
    const mp4 = createFile()
    const ready = new Promise<{ trackId: number; timescale: number; nb: number; codec: string; w: number; h: number; duration: number }>(
      (resolve, reject) => {
        mp4.onError = () => reject(new VideoOpenFailure('container'))
        mp4.onReady = (movie) => {
          const track = movie.videoTracks[0]
          if (!track) {
            reject(new VideoOpenFailure('container'))
            return
          }
          resolve({
            trackId: track.id,
            timescale: track.timescale,
            nb: track.nb_samples,
            codec: track.codec,
            w: track.video?.width ?? track.track_width,
            h: track.video?.height ?? track.track_height,
            duration: track.duration / track.timescale,
          })
        }
      },
    )
    try {
      mp4.appendBuffer(MP4BoxBuffer.fromArrayBuffer(buffer, 0))
      mp4.flush()
    } catch {
      throw new VideoOpenFailure('container')
    }
    const meta = await Promise.race([
      ready,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new VideoOpenFailure('container')), 5000),
      ),
    ])

    const description = decoderDescription(mp4, meta.trackId)
    const config: VideoDecoderConfig = {
      codec: meta.codec.startsWith('vp08') ? 'vp8' : meta.codec,
      codedWidth: meta.w,
      codedHeight: meta.h,
      ...(description ? { description } : {}),
    }
    const support = await VideoDecoder.isConfigSupported(config).catch(() => null)
    if (!support?.supported) throw new VideoOpenFailure('codec')

    // Alle Samples (mit Daten) einsammeln.
    const samples: Sample[] = []
    const all = new Promise<void>((resolve) => {
      mp4.onSamples = (_id, _user, list) => {
        samples.push(...list)
        if (samples.length >= meta.nb) resolve()
      }
    })
    mp4.setExtractionOptions(meta.trackId, null, { nbSamples: meta.nb })
    mp4.start()
    await Promise.race([all, new Promise<void>((r) => setTimeout(r, 3000))])
    if (samples.length === 0) throw new VideoOpenFailure('container')

    const frames: Frame[] = samples
      .map((sample, decodeIndex) => ({
        decodeIndex,
        sample,
        ts: Math.round((sample.cts * 1e6) / sample.timescale),
      }))
      .sort((a, b) => a.ts - b.ts)
    const duration = meta.duration || frames.length / 30
    return new VideoFrameSource(
      {
        width: meta.w,
        height: meta.h,
        frameCount: frames.length,
        duration,
        fps: duration > 0 ? frames.length / duration : 30,
      },
      config,
      samples,
      frames,
    )
  }

  /** Zeit (s) eines Bildes in Anzeige-Reihenfolge. */
  timeOf(index: number): number {
    const f = this.frames[Math.max(0, Math.min(this.frames.length - 1, index))]
    return f ? f.ts / 1e6 - this.frames[0].ts / 1e6 : 0
  }

  /**
   * Gewählte Bilder (Anzeige-Indizes, aufsteigend) dekodieren. `onFrame` bekommt
   * jedes gewünschte Bild genau einmal, in Anzeige-Reihenfolge; das Bild wird
   * danach freigegeben. Abbruch über `signal`.
   */
  async decode(
    wanted: readonly number[],
    onFrame: (frame: VideoFrame, index: number) => Promise<void>,
    signal?: AbortSignal,
  ): Promise<void> {
    if (wanted.length === 0) return
    const want = new Map<number, number>()
    for (const i of wanted) {
      const f = this.frames[i]
      if (f) want.set(f.ts, i)
    }
    // Ab dem letzten Schlüsselbild vor dem frühesten gewünschten Bild dekodieren.
    const firstDecode = Math.min(...wanted.map((i) => this.frames[i]?.decodeIndex ?? Infinity))
    let start = Math.min(firstDecode, this.samples.length - 1)
    while (start > 0 && !this.samples[start].is_sync) start--

    const pending: VideoFrame[] = []
    let failure: unknown = null
    const decoder = new VideoDecoder({
      output: (frame) => pending.push(frame),
      error: (e) => {
        failure = e
      },
    })
    decoder.configure(this.config)
    // Anzeige-Reihenfolge: B-Bilder kommen evtl. später; sortiert abarbeiten.
    let remaining = want.size
    const ready: { frame: VideoFrame; index: number }[] = []
    const drain = async (final: boolean) => {
      while (pending.length) {
        const frame = pending.shift()!
        const index = want.get(Math.round(frame.timestamp))
        if (index === undefined) frame.close()
        else ready.push({ frame, index })
      }
      ready.sort((a, b) => a.index - b.index)
      // Ohne Umordnung kann das kleinste fertige Bild sofort raus, sobald das
      // Dekodier-Fenster weit genug ist (ein paar Bilder Puffer für B-Bilder).
      while (ready.length && (final || ready.length > 4)) {
        const { frame, index } = ready.shift()!
        try {
          if (!signal?.aborted) await onFrame(frame, index)
        } finally {
          frame.close()
        }
        remaining--
      }
    }
    try {
      for (let d = start; d < this.samples.length && remaining > 0; d++) {
        if (signal?.aborted || failure) break
        const s = this.samples[d]
        decoder.decode(
          new EncodedVideoChunk({
            type: s.is_sync ? 'key' : 'delta',
            timestamp: Math.round((s.cts * 1e6) / s.timescale),
            duration: Math.round((s.duration * 1e6) / s.timescale),
            data: s.data!,
          }),
        )
        while (decoder.decodeQueueSize > 6 && !failure) {
          await new Promise((r) => setTimeout(r, 1))
        }
        await drain(false)
      }
      if (!signal?.aborted && !failure) await decoder.flush()
      await drain(true)
    } finally {
      for (const f of pending) f.close()
      for (const r of ready) r.frame.close()
      if (decoder.state !== 'closed') decoder.close()
    }
    if (failure) throw failure
  }

  /** Ein einzelnes Bild als Bitmap (Vorschau). */
  async bitmapAt(index: number): Promise<ImageBitmap> {
    let out: ImageBitmap | null = null
    await this.decode([index], async (frame) => {
      out = await createImageBitmap(frame)
    })
    if (!out) throw new Error('Bild nicht dekodiert.')
    return out
  }
}

/** avcC/hvcC/vpcC/av1C als Decoder-Beschreibung (ohne Box-Kopf). */
function decoderDescription(mp4: ReturnType<typeof createFile>, trackId: number): Uint8Array | undefined {
  const trak = mp4.getTrackById(trackId)
  for (const entry of trak.mdia.minf.stbl.stsd.entries) {
    const e = entry as unknown as Record<string, { write(s: DataStream): void } | undefined>
    const box = e.avcC ?? e.hvcC ?? e.vpcC ?? e.av1C
    if (box) {
      const stream = new DataStream(undefined, 0, Endianness.BIG_ENDIAN)
      box.write(stream)
      return new Uint8Array(stream.buffer as ArrayBuffer, 8)
    }
  }
  return undefined
}
