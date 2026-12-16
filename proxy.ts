import {NextResponse} from 'next/server';
import type {NextRequest} from 'next/server';
import {isPreviewRoute,refreshSession} from './lib/session-refresh.ts';
export async function proxy(request:NextRequest){
 if(isPreviewRoute(request.nextUrl.pathname)){
  if(process.env.VERCEL_ENV==='production')return NextResponse.redirect(new URL('/sign-in',request.url));
  return NextResponse.next();
 }
 return refreshSession(request,init=>NextResponse.next(init));
}
// Every page and API route; static files, images and the service worker are skipped.
export const config={matcher:['/((?!_next/static|_next/image|favicon\\.ico|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|map|txt|xml|json|webmanifest|woff2?|mp4|mp3|ics)$).*)']};
