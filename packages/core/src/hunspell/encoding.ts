import { DictionaryError } from './errors.ts';

/** Hunspell's names that are not labels of the Encoding standard. */
const ALIASES: Record<string, string> = {
  'microsoft-cp1251': 'windows-1251',
  'tis620-2533': 'tis-620',
};

/** Hunspell's assumption when an affix file has no SET line. */
export const DEFAULT_ENCODING = 'ISO8859-1';

/** Known to the platform, but not to Hunspell, which wants one byte per character or UTF-8. */
const MULTI_BYTE = /^(utf-16|gb|big5|euc-|shift_jis|iso-2022|replacement|x-user)/;

export function decoderFor(encoding: string): TextDecoder {
  const label = encoding.toLowerCase().replace(/^iso(?=\d)/, 'iso-');
  try {
    const decoder = new TextDecoder(ALIASES[label] ?? label, { ignoreBOM: true });
    if (!MULTI_BYTE.test(decoder.encoding)) return decoder;
  } catch {
    // Reported below.
  }
  throw new DictionaryError('unknown-encoding', `The affix file names the encoding "${encoding.slice(0, 40)}", which Hunspell does not know.`);
}

/** The way back into the dictionary's own encoding. Returns null for text that it cannot write. */
export function encoderFor(encoding: string): (text: string) => Uint8Array | null {
  const decoder = decoderFor(encoding);
  if (decoder.encoding === 'utf-8') {
    const encoder = new TextEncoder();
    return (text) => encoder.encode(text);
  }
  // The platform can only decode the old 8-bit encodings, so every byte is decoded once to learn the way back.
  const bytes = new Map<string, number>();
  for (let byte = 255; byte >= 0; byte--) bytes.set(decoder.decode(Uint8Array.of(byte)), byte);
  bytes.delete('\ufffd');
  return (text) => {
    const out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      const byte = bytes.get(text[i]!);
      if (byte === undefined) return null;
      out[i] = byte;
    }
    return out;
  };
}
