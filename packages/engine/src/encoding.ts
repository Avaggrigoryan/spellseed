/** Turns text into the bytes of a dictionary's own encoding and back. */
export interface Codec {
  /** null when the text has a character this encoding cannot write. */
  encode(text: string): Uint8Array | null;
  decode(bytes: Uint8Array): string;
}

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { ignoreBOM: true });

const utf8: Codec = {
  encode: (text) => utf8Encoder.encode(text),
  decode: (bytes) => utf8Decoder.decode(bytes),
};

/** Hunspell's names that are not labels of the Encoding standard. */
const ALIASES: Record<string, string> = {
  'microsoft-cp1251': 'windows-1251',
  'tis620-2533': 'tis-620',
};

const cache = new Map<string, Codec>([['utf-8', utf8]]);

/** @param name as written after SET in the affix file */
export function codecFor(name: string): Codec {
  const label = name.trim().toLowerCase().replace(/^iso(?=\d)/, 'iso-');
  const known = cache.get(label);
  if (known) return known;
  const codec = singleByteCodec(name, ALIASES[label] ?? label);
  cache.set(label, codec);
  return codec;
}

function singleByteCodec(name: string, label: string): Codec {
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(label);
  } catch {
    throw new Error(`The dictionary uses the encoding "${name}", which is not supported here.`);
  }
  // The platform can only decode these, so the way back comes from decoding every byte once.
  const bytes = new Map<string, number>();
  for (let byte = 255; byte >= 0; byte--) bytes.set(decoder.decode(Uint8Array.of(byte)), byte);
  bytes.delete('\ufffd');
  return {
    encode(text) {
      const out = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) {
        const byte = bytes.get(text[i]!);
        if (byte === undefined) return null;
        out[i] = byte;
      }
      return out;
    },
    decode: (input) => decoder.decode(input),
  };
}

/** The encoding an affix file declares. Hunspell assumes ISO 8859-1 when there is no SET line. */
export function declaredEncoding(aff: string): string {
  return /(?:^\ufeff?|\n)SET[ \t]+(\S+)/.exec(aff)?.[1] ?? 'ISO8859-1';
}
