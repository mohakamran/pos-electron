// Packs PNG files into a Windows .ico: node scripts/make-ico.mjs out.ico 16.png 32.png ...
import { readFileSync, writeFileSync } from 'node:fs';

const [output, ...inputs] = process.argv.slice(2);
const images = inputs.map((file) => readFileSync(file));
const HEADER = 6;
const ENTRY = 16;

const head = Buffer.alloc(HEADER + ENTRY * images.length);
head.writeUInt16LE(1, 2); // type: icon
head.writeUInt16LE(images.length, 4);
let offset = head.length;
images.forEach((png, i) => {
  const at = HEADER + ENTRY * i;
  head.writeUInt8(png.readUInt32BE(16) % 256, at); // PNG width; 256 is stored as 0
  head.writeUInt8(png.readUInt32BE(20) % 256, at + 1);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(png.length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += png.length;
});
writeFileSync(output, Buffer.concat([head, ...images]));
