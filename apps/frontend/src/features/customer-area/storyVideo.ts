import { mp4, type Mp4Sample } from "./mp4";
import { STORY_HEIGHT, STORY_WIDTH, type StoryFilm } from "./storyFilm";

/**
 * O story em vídeo (D-272), codificado no aparelho: nada vai para a Avenly. O
 * tamanho cheio vem primeiro; celular que não dá conta grava em 720.
 */
const FPS = 30;
const SIZES = [
  { bitrate: 7_000_000, codec: "avc1.640028", width: STORY_WIDTH },
  { bitrate: 7_000_000, codec: "avc1.4d0028", width: STORY_WIDTH },
  { bitrate: 4_000_000, codec: "avc1.42e01f", width: 720 },
];

type Config = VideoEncoderConfig & { height: number; width: number };

async function bestConfig(): Promise<Config | null> {
  if (typeof VideoEncoder === "undefined") return null;
  for (const { bitrate, codec, width } of SIZES) {
    const config: Config = {
      avc: { format: "avc" },
      bitrate,
      codec,
      framerate: FPS,
      height: (width / STORY_WIDTH) * STORY_HEIGHT,
      latencyMode: "quality",
      width,
    };
    const { supported } = await VideoEncoder.isConfigSupported(config).catch(
      () => ({ supported: false }),
    );
    if (supported) return config;
  }
  return null;
}

/** Aparelho sem isso fica só com a imagem. */
export async function canMakeVideo(): Promise<boolean> {
  return (await bestConfig()) !== null;
}

export async function storyVideo(
  film: StoryFilm,
  {
    onProgress,
    signal,
  }: { onProgress: (part: number) => void; signal: AbortSignal },
): Promise<Blob> {
  const config = await bestConfig();
  if (!config) throw new Error("Video encoding unavailable");
  const { height, width } = config;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("Canvas unavailable");
  context.scale(width / STORY_WIDTH, height / STORY_HEIGHT);

  const samples: Mp4Sample[] = [];
  let avcC: Uint8Array | null = null;
  let failure: Error | null = null;
  const encoder = new VideoEncoder({
    error: (error) => {
      failure = error;
    },
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === "key" });
      const description = meta?.decoderConfig?.description;
      if (description && !avcC) avcC = bytesOf(description);
    },
  });
  try {
    encoder.configure(config);
    const frames = Math.round(film.duration * FPS);
    for (let index = 0; index < frames; index += 1) {
      film.draw(context, index / FPS);
      const frame = new VideoFrame(canvas, {
        duration: 1e6 / FPS,
        timestamp: Math.round((index * 1e6) / FPS),
      });
      encoder.encode(frame, { keyFrame: index % (FPS * 2) === 0 });
      frame.close();
      onProgress((index + 1) / frames);
      // Devolve a vez à tela, e espera o codificador se ele ficar para trás.
      do await new Promise((resolve) => setTimeout(resolve));
      while (encoder.encodeQueueSize > 6 && !failure && !signal.aborted);
      if (failure) throw failure as Error;
      signal.throwIfAborted();
    }
    await encoder.flush();
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  if (failure) throw failure as Error;
  if (!avcC || samples.length === 0) throw new Error("Empty video");
  return mp4({ avcC, fps: FPS, height, samples, width });
}

function bytesOf(source: AllowSharedBufferSource): Uint8Array {
  return ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice()
    : new Uint8Array(source).slice();
}
