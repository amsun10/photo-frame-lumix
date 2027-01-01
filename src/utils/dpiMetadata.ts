/**
 * Inject physical DPI metadata directly into JPEG (JFIF APP0 + minimal EXIF APP1)
 * and PNG (pHYs chunk) binary blobs so Windows, macOS, Photoshop and photo printing
 * labs read the exact 4/5/6-inch physical dimensions.
 */

function crc32Table(): Uint32Array {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = crc32Table();

function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function writeUint16BE(buf: Uint8Array, offset: number, val: number) {
  buf[offset] = (val >>> 8) & 0xff;
  buf[offset + 1] = val & 0xff;
}

function writeUint32BE(buf: Uint8Array, offset: number, val: number) {
  buf[offset] = (val >>> 24) & 0xff;
  buf[offset + 1] = (val >>> 16) & 0xff;
  buf[offset + 2] = (val >>> 8) & 0xff;
  buf[offset + 3] = val & 0xff;
}

function buildJfifApp0(dpi: number): Uint8Array {
  const app0 = new Uint8Array(18);
  app0[0] = 0xff;
  app0[1] = 0xe0;
  writeUint16BE(app0, 2, 16); // length including length bytes
  // "JFIF\0"
  app0[4] = 0x4a;
  app0[5] = 0x46;
  app0[6] = 0x49;
  app0[7] = 0x46;
  app0[8] = 0x00;
  app0[9] = 0x01; // major version
  app0[10] = 0x01; // minor version
  app0[11] = 0x01; // units: pixels per inch
  writeUint16BE(app0, 12, dpi);
  writeUint16BE(app0, 14, dpi);
  app0[16] = 0; // thumb width
  app0[17] = 0; // thumb height
  return app0;
}

/** Minimal big-endian TIFF/EXIF APP1 carrying XResolution, YResolution, ResolutionUnit=2 */
function buildExifDpiApp1(dpi: number): Uint8Array {
  // Payload: "Exif\0\0" (6) + TIFF header (8) + IFD0 count (2) + 3 entries (36) + nextIFD (4) + 2 rationals (16) = 72
  const payloadLen = 72;
  const seg = new Uint8Array(2 + 2 + payloadLen);
  seg[0] = 0xff;
  seg[1] = 0xe1;
  writeUint16BE(seg, 2, 2 + payloadLen);
  const p = 4;
  // "Exif\0\0"
  seg[p] = 0x45;
  seg[p + 1] = 0x78;
  seg[p + 2] = 0x69;
  seg[p + 3] = 0x66;
  seg[p + 4] = 0x00;
  seg[p + 5] = 0x00;
  // TIFF header (big-endian "MM", 0x002A, offset 8)
  const t = p + 6;
  seg[t] = 0x4d;
  seg[t + 1] = 0x4d;
  writeUint16BE(seg, t + 2, 0x002a);
  writeUint32BE(seg, t + 4, 8);
  // IFD0 at t + 8
  const ifd = t + 8;
  writeUint16BE(seg, ifd, 3); // 3 entries
  const valBase = 8 + 2 + 3 * 12 + 4; // offset from t = 50
  // Entry 1: XResolution (0x011A), RATIONAL (5), count 1, offset valBase
  writeUint16BE(seg, ifd + 2, 0x011a);
  writeUint16BE(seg, ifd + 4, 5);
  writeUint32BE(seg, ifd + 6, 1);
  writeUint32BE(seg, ifd + 10, valBase);
  // Entry 2: YResolution (0x011B), RATIONAL (5), count 1, offset valBase + 8
  writeUint16BE(seg, ifd + 14, 0x011b);
  writeUint16BE(seg, ifd + 16, 5);
  writeUint32BE(seg, ifd + 18, 1);
  writeUint32BE(seg, ifd + 22, valBase + 8);
  // Entry 3: ResolutionUnit (0x0128), SHORT (3), count 1, value 2 (inches)
  writeUint16BE(seg, ifd + 26, 0x0128);
  writeUint16BE(seg, ifd + 28, 3);
  writeUint32BE(seg, ifd + 30, 1);
  writeUint16BE(seg, ifd + 34, 2);
  writeUint16BE(seg, ifd + 36, 0);
  // Next IFD = 0
  writeUint32BE(seg, ifd + 38, 0);
  // Rational values
  writeUint32BE(seg, t + valBase, dpi);
  writeUint32BE(seg, t + valBase + 4, 1);
  writeUint32BE(seg, t + valBase + 8, dpi);
  writeUint32BE(seg, t + valBase + 12, 1);
  return seg;
}

function patchJpegDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return bytes;
  }
  const safeDpi = Math.max(72, Math.min(2400, Math.round(dpi)));
  // Check if JFIF APP0 already exists right after SOI
  if (bytes[2] === 0xff && bytes[3] === 0xe0 && bytes.length >= 20) {
    const segLen = (bytes[4] << 8) | bytes[5];
    const isJfif =
      bytes[6] === 0x4a &&
      bytes[7] === 0x46 &&
      bytes[8] === 0x49 &&
      bytes[9] === 0x46 &&
      bytes[10] === 0x00;
    if (isJfif && segLen >= 16) {
      const patched = new Uint8Array(bytes.length + buildExifDpiApp1(safeDpi).length);
      const app0End = 4 + segLen;
      patched.set(bytes.subarray(0, app0End), 0);
      patched[13] = 0x01; // units = inch
      writeUint16BE(patched, 14, safeDpi);
      writeUint16BE(patched, 16, safeDpi);
      const exif = buildExifDpiApp1(safeDpi);
      patched.set(exif, app0End);
      patched.set(bytes.subarray(app0End), app0End + exif.length);
      return patched;
    }
  }

  const app0 = buildJfifApp0(safeDpi);
  const exif = buildExifDpiApp1(safeDpi);
  const out = new Uint8Array(bytes.length + app0.length + exif.length);
  out[0] = 0xff;
  out[1] = 0xd8;
  out.set(app0, 2);
  out.set(exif, 2 + app0.length);
  out.set(bytes.subarray(2), 2 + app0.length + exif.length);
  return out;
}

function buildPngPhysChunk(dpi: number): Uint8Array {
  const ppm = Math.round(dpi / 0.0254);
  // 4 (length) + 4 ("pHYs") + 9 (data) + 4 (crc) = 21
  const chunk = new Uint8Array(21);
  writeUint32BE(chunk, 0, 9);
  chunk[4] = 0x70; // p
  chunk[5] = 0x48; // H
  chunk[6] = 0x59; // Y
  chunk[7] = 0x73; // s
  writeUint32BE(chunk, 8, ppm);
  writeUint32BE(chunk, 12, ppm);
  chunk[16] = 1; // unit is meter
  const crc = crc32(chunk, 4, 17);
  writeUint32BE(chunk, 17, crc);
  return chunk;
}

function patchPngDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 33 || !sig.every((b, i) => bytes[i] === b)) {
    return bytes;
  }
  const safeDpi = Math.max(72, Math.min(2400, Math.round(dpi)));
  const phys = buildPngPhysChunk(safeDpi);

  // Locate IHDR end and remove any existing pHYs chunk
  const ihdrLen =
    (bytes[8] << 24) | (bytes[9] << 16) | (bytes[10] << 8) | bytes[11];
  const afterIhdr = 8 + 4 + 4 + ihdrLen + 4;
  const pieces: Uint8Array[] = [bytes.subarray(0, afterIhdr), phys];
  let offset = afterIhdr;
  while (offset + 12 <= bytes.length) {
    const len =
      ((bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3]) >>>
      0;
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );
    const chunkEnd = offset + 12 + len;
    if (chunkEnd > bytes.length) {
      pieces.push(bytes.subarray(offset));
      break;
    }
    if (type !== 'pHYs') {
      pieces.push(bytes.subarray(offset, chunkEnd));
    }
    offset = chunkEnd;
  }

  const totalLen = pieces.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of pieces) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

export async function injectDpiIntoBlob(blob: Blob, dpi: number): Promise<Blob> {
  if (!Number.isFinite(dpi) || dpi <= 0) return blob;
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let patched: Uint8Array = bytes;
  if (blob.type === 'image/jpeg') {
    patched = patchJpegDpi(bytes, dpi);
  } else if (blob.type === 'image/png') {
    patched = patchPngDpi(bytes, dpi);
  }
  const copy = new Uint8Array(patched.byteLength);
  copy.set(patched);
  return new Blob([copy], { type: blob.type });
}
