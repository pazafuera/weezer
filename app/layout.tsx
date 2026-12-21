import './globals.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { WeezerProvider } from './context/WeezerContext';
import BuildVersionCheck from './components/BuildVersionCheck';
import MetaPixel from './components/MetaPixel';

const inter = Inter({ subsets: ['latin'] });

// Canonical site URL comes from the environment so previews, staging,
// and production each describe themselves correctly. Falls back to the
// production domain. Set NEXT_PUBLIC_SITE_URL in Vercel per environment.
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ?? 'https://rankingweezer.com';

export const metadata: Metadata = {
  // viewport-fit=cover so env(safe-area-inset-bottom) reports
  // the real inset — the fixed bottom tab bar pads itself clear
  // of the iPhone home indicator (Mark, Dec 20, 2026). (Next
  // 13: viewport lives inside metadata.)
  viewport: 'width=device-width, initial-scale=1, viewport-fit=cover',
  metadataBase: new URL(siteUrl),
  title: 'Ranking Weezer',
  description:
    'Rank all 218 Weezer songs your way — triage, refine, and compare your list with friends on RankingWeezer.com.',
  openGraph: {
    title: 'Ranking Weezer',
    description:
      'Rank all 218 Weezer songs, discover your Fan Tribe and Era DNA, and compare lists with friends.',
    url: siteUrl,
    siteName: 'Ranking Weezer',
    images: [
      {
        url: '/api/og-default',
        width: 1200,
        height: 630,
        alt: 'Ranking Weezer',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ranking Weezer',
    description:
      'Rank all 218 Weezer songs, discover your Fan Tribe and Era DNA, and compare lists with friends.',
    images: ['/api/og-default'],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <BuildVersionCheck />
        <MetaPixel />
        <WeezerProvider>{children}</WeezerProvider>
      </body>
    </html>
  );
}
