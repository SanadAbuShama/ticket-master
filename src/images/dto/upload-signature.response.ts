import { z } from 'zod';

export const uploadSignatureSchema = z.object({
  signature: z.string(),
  apiKey: z.string(),
  cloudName: z.string(),
  timestamp: z.int(),
  assetFolder: z.string(),
  publicIdPrefix: z.string(),
  allowedFormats: z.string(),
});

export type UploadSignature = z.infer<typeof uploadSignatureSchema>;
