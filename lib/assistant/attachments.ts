// Base64 plus JSON must stay below Vercel’s 4.5 MB request limit.
export const ATTACHMENT_MAX_BYTES = 3 * 1024 * 1024;
export const ATTACHMENT_BODY_LIMIT = Math.ceil(ATTACHMENT_MAX_BYTES / 3) * 4 + 8192;

const formats = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
} as const;
type Extension = keyof typeof formats;

export const ATTACHMENT_ACCEPT = [...Object.keys(formats).map(extension => '.' + extension), ...new Set(Object.values(formats)), '.heic', '.heif', 'image/heic', 'image/heif'].join(',');
export const ATTACHMENT_ERROR = 'Choose a photo or a PDF, text, CSV, Word, Excel or PowerPoint file up to 3 MB.';

export function attachmentExtension(name: string): Extension | undefined {
  const extension = name.split('.').at(-1)?.toLowerCase();
  if (name.includes('.') && extension && Object.hasOwn(formats, extension)) return extension as Extension;
}

export type Attachment = {filename: string; mime: typeof formats[Extension]; data: string};

export function parseAttachment(input: unknown): Attachment | undefined {
  if (input === undefined) return;
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error(ATTACHMENT_ERROR);
  const {name, data} = input as Record<string, unknown>;
  const extension = typeof name === 'string' && name.length <= 255 ? attachmentExtension(name) : undefined;
  if (!extension || typeof data !== 'string' || !data || data.length > Math.ceil(ATTACHMENT_MAX_BYTES / 3) * 4) {
    throw new Error(ATTACHMENT_ERROR);
  }

  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length || bytes.length > ATTACHMENT_MAX_BYTES || bytes.toString('base64') !== data) {
    throw new Error(ATTACHMENT_ERROR);
  }

  const prefix = bytes.subarray(0, 12);
  const ascii = prefix.toString('ascii');
  let valid: boolean;
  switch (extension) {
    case 'jpg':
    case 'jpeg': valid = prefix.subarray(0, 3).equals(Buffer.from([255, 216, 255])); break;
    case 'png': valid = prefix.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])); break;
    case 'webp': valid = ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP'; break;
    case 'pdf': valid = ascii.startsWith('%PDF-'); break;
    case 'txt':
    case 'csv':
      try { new TextDecoder('utf-8', {fatal: true}).decode(bytes); valid = !bytes.includes(0); }
      catch { valid = false; }
      break;
    default: valid = prefix.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]));
  }
  if (!valid) throw new Error(ATTACHMENT_ERROR);
  return {filename: 'attachment.' + extension, mime: formats[extension], data};
}
