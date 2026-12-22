import { Injectable } from '@nestjs/common';
import { ImagesService } from '../src/images/images.service.js';
import type { UploadSignature } from '../src/images/upload-signature.response.js';

export const FAKE_IMAGE_BASE_URL = 'https://images.test';

@Injectable()
export class FakeImagesService extends ImagesService {
  override signUpload(folder: string): UploadSignature {
    return {
      signature: 'fake-signature',
      apiKey: 'fake-api-key',
      cloudName: 'fake-cloud',
      timestamp: 1_800_000_000,
      assetFolder: folder,
      publicIdPrefix: folder,
      allowedFormats: 'jpg,png,webp',
    };
  }

  override buildImageUrl(publicId: string): string {
    return `${FAKE_IMAGE_BASE_URL}/${publicId}`;
  }
}
