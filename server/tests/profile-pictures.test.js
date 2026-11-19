import assert from 'node:assert/strict';
import { it } from 'node:test';
import sharp from 'sharp';
import { preparePicture } from '../src/services/profile-pictures.js';

it('center crops a wide image before resizing both variants', async () => {
  const center = Buffer.alloc(40 * 40 * 3, 255);
  const image = await sharp({ create: { width: 120, height: 40, channels: 3, background: 'black' } })
    .composite([{ input: center, raw: { width: 40, height: 40, channels: 3 }, left: 40, top: 0 }])
    .png().toBuffer();
  const { full, thumb } = await preparePicture(image);
  for (const [buffer, size] of [[full, 512], [thumb, 96]]) {
    const { data, info } = await sharp(buffer).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [size, size]);
    // Scaling the whole width would leave black bands on both sides.
    for (const fraction of [0.1, 0.9]) {
      const x = Math.floor(size * fraction);
      assert.ok(data[(Math.floor(size / 2) * size + x) * info.channels] > 240);
    }
  }
});
