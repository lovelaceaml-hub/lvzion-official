import {ATTACHMENT_MAX_BYTES,attachmentExtension} from './attachments.ts';

const PHOTO_SOURCE_LIMIT = 30 * 1024 * 1024;
const MAX_EDGE = 2400;
const supportedImages = new Set(['jpg','jpeg','png','webp']);
const imageTypes = new Map([
 ['image/jpeg','jpg'],['image/png','png'],['image/webp','webp'],
 ['image/heic','heic'],['image/heif','heif'],
]);

/** Some mobile file pickers provide a MIME type but no useful extension. */
export function photoExtension(file: Pick<File,'name'|'type'>): string | undefined {
 const suffix = file.name.match(/\.(jpe?g|png|webp|heic|heif)$/i)?.[1]?.toLowerCase();
 return suffix ?? imageTypes.get(file.type.toLowerCase());
}

export function attachmentIssue(file: Pick<File,'name'|'type'|'size'>): string | undefined {
 if (!file.size) return 'That file is empty. Choose a different file.';
 if (photoExtension(file)) return file.size > PHOTO_SOURCE_LIMIT ? 'Choose a photo under 30 MB.' : undefined;
 if (!attachmentExtension(file.name)) return 'Choose a photo or a PDF, text, CSV, Word, Excel or PowerPoint file.';
 if (file.size > ATTACHMENT_MAX_BYTES) return 'This document is over 3 MB. Try a smaller file or attach just the pages you need.';
}

export async function prepareAttachment(file: File): Promise<File> {
 const issue = attachmentIssue(file);
 if (issue) throw new Error(issue);
 const extension = photoExtension(file);
 if (!extension) return file;
 if (supportedImages.has(extension) && file.size <= ATTACHMENT_MAX_BYTES) {
  return attachmentExtension(file.name) === extension ? file :
   new File([file], 'photo.' + extension, {type: file.type});
 }
 // Decode on the device. Upload only the resulting JPEG, not the original or its metadata.
 const url = URL.createObjectURL(file);
 let canvas: HTMLCanvasElement | undefined;
 try {
  const image = new Image();
  image.src = url;
  await image.decode();
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('Empty photo');
  canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', {alpha:false});
  if (!ctx) throw new Error('Canvas unavailable');
  for (const [maxEdge,quality] of [[MAX_EDGE,0.9],[2000,0.8],[1600,0.7]]) {
   const scale = Math.min(1,maxEdge/Math.max(image.naturalWidth,image.naturalHeight));
   canvas.width = Math.max(1,Math.round(image.naturalWidth*scale));
   canvas.height = Math.max(1,Math.round(image.naturalHeight*scale));
   ctx.fillStyle = '#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const target = canvas;
   const jpeg = await new Promise<Blob|null>(resolve=>target.toBlob(resolve,'image/jpeg',quality));
   if (jpeg?.type==='image/jpeg' && jpeg.size && jpeg.size<=ATTACHMENT_MAX_BYTES)
    return new File([jpeg],'photo.jpg',{type:'image/jpeg'});
  }
 } catch {
  // Fall through to a specific, actionable error without exposing browser internals.
 } finally {
  URL.revokeObjectURL(url);
  if (canvas) canvas.width = canvas.height = 1;
 }
 throw new Error(extension==='heic'||extension==='heif'
  ? 'This device could not read the HEIC photo. Try a screenshot or export it as JPEG.'
  : 'This photo could not be prepared. Try a smaller photo or a screenshot.');
}
