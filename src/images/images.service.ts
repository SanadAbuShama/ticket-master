import { Injectable } from '@nestjs/common';
import cloudinary from 'cloudinary';
import type { UploadSignature } from './upload-signature.response.js';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../env.schema.js';
import type { ImageUrlOptions } from './images.types.js';

@Injectable()
export class ImagesService {
  private readonly cloudName: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    this.cloudName = config.getOrThrow('CLOUDINARY_CLOUD_NAME');
    this.apiKey = config.getOrThrow('CLOUDINARY_API_KEY');
    this.apiSecret = config.getOrThrow('CLOUDINARY_API_SECRET');
  }

  signUpload(folder: string): UploadSignature {
    const params = {
      timestamp: Math.round(Date.now() / 1000),
      asset_folder: folder,
      public_id_prefix: folder,
      allowed_formats: 'jpg,png,webp',
    };

    const signature = cloudinary.v2.utils.api_sign_request(params, this.apiSecret);

    return {
      signature,
      apiKey: this.apiKey,
      cloudName: this.cloudName,
      timestamp: params.timestamp,
      assetFolder: params.asset_folder,
      publicIdPrefix: params.public_id_prefix,
      allowedFormats: params.allowed_formats,
    };
  }

  buildImageUrl(publicId: string, { width }: ImageUrlOptions = {}): string {
    return cloudinary.v2.url(publicId, {
      cloud_name: this.cloudName,
      secure: true,
      transformation: [
        {
          ...(width !== undefined && { width, crop: 'limit' }),
          fetch_format: 'auto',
          quality: 'auto',
        },
      ],
    });
  }

  isInFolder(publicId: string, folder: string): boolean {
    return publicId.startsWith(`${folder}/`);
  }
}
