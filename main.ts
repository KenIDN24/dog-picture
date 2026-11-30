import { copyFileSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const assetPath = join(here, "entry.jpg");
const outPath = "/output/entry.png";

// Gate (sealed scorer): /output/entry.png must be a whole PNG or JPEG,
// at most 1 MiB (1,048,576 bytes) and at most 1024x1024 pixels.
const MAX_BYTES = 1_048_576;

const bytes = readFileSync(assetPath);

// Self-check 1: the asset must be a JPEG (magic bytes FF D8 FF).
if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
  throw new Error("entry.jpg is not a JPEG (bad magic bytes)");
}

// Self-check 2: size must fit the 1 MiB gate.
if (bytes.length > MAX_BYTES) {
  throw new Error(`entry.jpg is ${bytes.length} bytes, over the 1 MiB gate`);
}

// Self-check 3: parse the JPEG SOF marker and enforce the 1024x1024 cap.
// A JPEG is a sequence of 0xFFxx segments; SOF0 (0xC0) / SOF2 (0xC2) carry
// height (2 bytes) then width (2 bytes) right after the segment length.
function jpegDimensions(buf: Buffer): { width: number; height: number } {
  let i = 2; // skip SOI (FF D8)
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) throw new Error(`bad JPEG segment marker at offset ${i}`);
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue; // standalone markers, no length field
    }
    const segLen = buf.readUInt16BE(i + 2);
    if (marker === 0xc0 || marker === 0xc2) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + segLen;
  }
  throw new Error("no JPEG SOF marker found");
}

const dims = jpegDimensions(bytes);
if (dims.width > 1024 || dims.height > 1024) {
  throw new Error(`image is ${dims.width}x${dims.height}, over the 1024x1024 gate`);
}
console.log(`asset verified: JPEG ${dims.width}x${dims.height}, ${bytes.length} bytes`);

mkdirSync("/output", { recursive: true });
copyFileSync(assetPath, outPath);

const written = statSync(outPath);
if (written.size !== bytes.length) {
  throw new Error(`wrote ${written.size} bytes, expected ${bytes.length}`);
}

// Self-check 4: re-read the output and confirm it is the same JPEG.
const outBytes = readFileSync(outPath);
if (!outBytes.equals(bytes)) {
  throw new Error("output bytes differ from the asset");
}
if (outBytes[0] !== 0xff || outBytes[1] !== 0xd8) {
  throw new Error("output is not a JPEG");
}
console.log(`wrote /output/entry.png (${written.size} bytes, JPEG ${dims.width}x${dims.height})`);
