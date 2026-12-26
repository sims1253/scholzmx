// One still of the pixel grotto, drawn at build time: for link previews, and for browsers
// that cannot run the moving one.
import sharp from 'sharp';
import { createGrotto } from '../../lib/pixel/grotto.ts';

export async function GET(): Promise<Response> {
  const { pixels, width, height } = createGrotto('dusk', 'summer').frame(5000);
  const png = await sharp(new Uint8Array(pixels.buffer), { raw: { width, height, channels: 4 } })
    .resize(width * 4, height * 4, { kernel: 'nearest' })
    .png({ palette: true })
    .toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
}
