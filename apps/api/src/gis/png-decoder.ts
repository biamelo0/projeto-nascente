import { inflateSync } from 'node:zlib';

export interface DecodedPng {
  width: number;
  height: number;
  channels: number;
  data: Uint8Array;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(buffer: Uint8Array): DecodedPng {
  if (
    buffer.length < 33 ||
    buffer[0] !== 137 ||
    buffer[1] !== 80 ||
    buffer[2] !== 78 ||
    buffer[3] !== 71
  ) {
    throw new Error('Arquivo PNG inválido.');
  }

  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Uint8Array[] = [];

  while (offset + 8 <= buffer.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(
      buffer[offset + 4],
      buffer[offset + 5],
      buffer[offset + 6],
      buffer[offset + 7],
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buffer.length) break;

    if (type === 'IHDR') {
      width = view.getUint32(dataStart);
      height = view.getUint32(dataStart + 4);
      bitDepth = buffer[dataStart + 8];
      colorType = buffer[dataStart + 9];
    } else if (type === 'IDAT') {
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || bitDepth !== 8) {
    throw new Error(`PNG não suportado (dimensões ${width}x${height}, bitDepth=${bitDepth}).`);
  }

  const channels = colorType === 2 ? 3 : colorType === 6 ? 4 : 0;
  if (channels === 0) {
    throw new Error(`Formato de cor PNG não suportado (colorType=${colorType}).`);
  }

  const totalIdatLength = idatChunks.reduce((acc, c) => acc + c.length, 0);
  const compressed = new Uint8Array(totalIdatLength);
  let pos = 0;
  for (const chunk of idatChunks) {
    compressed.set(chunk, pos);
    pos += chunk.length;
  }

  const inflated = inflateSync(compressed);
  const stride = width * channels;
  const output = new Uint8Array(height * stride);

  for (let y = 0; y < height; y++) {
    const filterType = inflated[y * (stride + 1)];
    const srcRowOffset = y * (stride + 1) + 1;
    const dstRowOffset = y * stride;

    for (let x = 0; x < stride; x++) {
      const raw = inflated[srcRowOffset + x];
      const left = x >= channels ? output[dstRowOffset + x - channels] : 0;
      const up = y > 0 ? output[dstRowOffset - stride + x] : 0;
      const upLeft =
        y > 0 && x >= channels ? output[dstRowOffset - stride + x - channels] : 0;

      let recon = raw;
      if (filterType === 1) {
        recon = (raw + left) & 0xff;
      } else if (filterType === 2) {
        recon = (raw + up) & 0xff;
      } else if (filterType === 3) {
        recon = (raw + Math.floor((left + up) / 2)) & 0xff;
      } else if (filterType === 4) {
        recon = (raw + paethPredictor(left, up, upLeft)) & 0xff;
      }

      output[dstRowOffset + x] = recon;
    }
  }

  return { width, height, channels, data: output };
}

export function decodeTerrariumElevationMeters(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}
