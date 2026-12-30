// Placeholder app icons. Replace the artwork and run `npm run icons`.
import sharp from "sharp";

const art = (scale) => `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#f9a8d4"/>
  </linearGradient></defs>
  <rect width="512" height="512" fill="url(#sky)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <circle cx="352" cy="150" r="46" fill="#fff7ed"/>
    <path d="M20 390 L190 170 L300 320 L360 250 L492 390 Z" fill="#7d93c4"/>
    <path d="M150 222 L190 170 L228 222 L204 214 L188 232 L172 214 Z" fill="#fff"/>
    <path d="M20 390 Q256 320 492 390 L492 440 L20 440 Z" fill="#86b29a"/>
    <path d="M112 300 l34 70 h-68 Z M392 318 l30 60 h-60 Z" fill="#3f6b57"/>
  </g>
</svg>`;

const out = async (file, size, scale) => sharp(Buffer.from(art(scale))).resize(size, size).png().toFile(file);

await out("public/icons/icon-192.png", 192, 1);
await out("public/icons/icon-512.png", 512, 1);
await out("public/icons/maskable-512.png", 512, 0.78);
await out("app/icon.png", 192, 1);
await out("app/apple-icon.png", 180, 1);
