/**
 * Um MP4 mudo de uma faixa H.264 (D-272), o formato que o Instagram aceita. O
 * navegador codifica os quadros e não os embrulha em arquivo; aqui só se
 * escreve o índice. Sem quadros B: a ordem de gravar é a de mostrar.
 */
export interface Mp4Sample {
  data: Uint8Array;
  key: boolean;
}

const TIMESCALE = 30_000;

const join = (parts: Uint8Array[]) => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};
const u32 = (...values: number[]) => {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((value, index) => view.setUint32(index * 4, value));
  return bytes;
};
const u16 = (...values: number[]) =>
  new Uint8Array(values.flatMap((value) => [(value >> 8) & 255, value & 255]));
const ascii = (text: string) =>
  new Uint8Array([...text].map((letter) => letter.charCodeAt(0)));
const box = (type: string, ...parts: Uint8Array[]) => {
  const body = join(parts);
  return join([u32(body.length + 8), ascii(type), body]);
};
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

export function mp4({
  avcC,
  fps,
  height,
  samples,
  width,
}: {
  /** Configuração do decodificador, como o codificador a entrega. */
  avcC: Uint8Array;
  fps: number;
  height: number;
  samples: Mp4Sample[];
  width: number;
}): Blob {
  const each = TIMESCALE / fps;
  const duration = samples.length * each;
  const ftyp = box("ftyp", ascii("isom"), u32(0x200), ascii("isomiso2avc1mp41"));
  const avc1 = box(
    "avc1",
    new Uint8Array(6),
    u16(1),
    new Uint8Array(16),
    u16(width, height),
    u32(0x480000, 0x480000, 0),
    u16(1),
    new Uint8Array(32),
    u16(24, 0xffff),
    box("avcC", avcC),
    // Cores de vídeo (BT.709): sem isso, cada aparelho escolhe a sua.
    box("colr", ascii("nclx"), u16(1, 1, 1), new Uint8Array([0])),
  );
  const keys = samples.flatMap(({ key }, index) => (key ? [index + 1] : []));
  const index = (offset: number) =>
    box(
      "moov",
      box(
        "mvhd",
        u32(0, 0, 0, TIMESCALE, duration, 0x10000),
        u16(0x100, 0),
        u32(0, 0),
        MATRIX,
        new Uint8Array(24),
        u32(2),
      ),
      box(
        "trak",
        box(
          "tkhd",
          u32(3, 0, 0, 1, 0, duration, 0, 0),
          new Uint8Array(8),
          MATRIX,
          u32(width * 0x10000, height * 0x10000),
        ),
        box(
          "mdia",
          box("mdhd", u32(0, 0, 0, TIMESCALE, duration), u16(0x55c4, 0)),
          box(
            "hdlr",
            u32(0, 0),
            ascii("vide"),
            new Uint8Array(12),
            ascii("Video\0"),
          ),
          box(
            "minf",
            box("vmhd", u32(1), new Uint8Array(8)),
            box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))),
            box(
              "stbl",
              box("stsd", u32(0, 1), avc1),
              box("stts", u32(0, 1, samples.length, each)),
              box("stss", u32(0, keys.length, ...keys)),
              box("stsc", u32(0, 1, 1, samples.length, 1)),
              box(
                "stsz",
                u32(0, 0, samples.length, ...samples.map(({ data }) => data.length)),
              ),
              box("stco", u32(0, 1, offset)),
            ),
          ),
        ),
      ),
    );
  // O índice vem antes, para tocar sem baixar tudo; o tamanho dele não muda.
  const start = ftyp.length + index(0).length + 8;
  const size = samples.reduce((sum, { data }) => sum + data.length, 8);
  return new Blob(
    [ftyp, index(start), u32(size), ascii("mdat"), ...samples.map(({ data }) => data)] as BlobPart[],
    { type: "video/mp4" },
  );
}
