import type {Metadata} from 'next';
import type {ReactNode} from 'react';

// Link previews for every concert page (group chats, texts, email). The picture is opengraph-image.jpg in this folder.
const description = 'The Words of Mother’s Love That Bring Peace, a Healing Concert at the World Mission Society Church of God in Las Vegas.';
export const metadata: Metadata = {
  description,
  openGraph: {title: 'Healing Concert · The Words of Mother’s Love That Bring Peace', description, siteName: 'LV Zion', type: 'website'},
  twitter: {card: 'summary_large_image', title: 'Healing Concert · The Words of Mother’s Love That Bring Peace', description},
};

export default function ConcertLayout({children}: {children: ReactNode}) {
  return children;
}
