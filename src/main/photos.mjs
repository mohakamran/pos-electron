import { stat } from 'node:fs/promises';
import { dialog, nativeImage } from 'electron';
import { AppError } from '../shared/errors.mjs';

const WIDTH = 480;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** The renderer never sees a path: main opens the picker, re-encodes, and stores the result. */
export function createPhotos({ catalog, getWindow }) {
  return {
    choose: async (actor, { productId }) => {
      const { canceled, filePaths } = await dialog.showOpenDialog(getWindow(), {
        properties: ['openFile'],
        filters: [{ name: 'Photos', extensions: ['jpg', 'jpeg', 'png'] }],
      });
      if (canceled || !filePaths[0]) return { saved: false };
      if ((await stat(filePaths[0])).size > MAX_FILE_BYTES) {
        throw new AppError('VALIDATION', 'That photo is over 25 MB. Choose a smaller one.');
      }
      const image = nativeImage.createFromPath(filePaths[0]);
      if (image.isEmpty()) throw new AppError('VALIDATION', 'That file is not a readable JPEG or PNG.');
      const { width } = image.getSize();
      const jpeg = image.resize({ width: Math.min(width, WIDTH), quality: 'best' }).toJPEG(82);
      catalog.setPhoto(actor, { productId, jpeg });
      return { saved: true };
    },
  };
}
