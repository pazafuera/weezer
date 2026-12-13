import './globals.css';
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { WeezerProvider } from './context/WeezerContext';
import BuildVersionCheck from './components/BuildVersionCheck';
import MetaPixel from './components/MetaPixel';
import MaintenanceGate from './components/MaintenanceGate';

const inter = Inter({ subsets: ['latin'] });

// Canonical site URL comes from the environment so previews, staging,
// and production each describe themselves correctly. Falls back to the
// production domain. Set NEXT_PUBLIC_SITE_URL in Vercel per environment.
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ?? 'https://rankingweezer.com';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'All My Favorite Songs | The Weezer Song Ranking Project',
  description:
    'Rank all 218 Weezer songs your way — triage, refine, and compare your list with friends on RankingWeezer.com.',
  openGraph: {
    title: 'All My Favorite Songs | The Weezer Song Ranking Project',
    description:
      'Rank all 218 Weezer songs, discover your Fan Tribe and Era DNA, and compare lists with friends.',
    url: siteUrl,
    siteName: 'Ranking Weezer',
    images: [
      {
        url: '/api/og-default',
        width: 1200,
        height: 630,
        alt: 'Ranking Weezer — All My Favorite Songs',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'All My Favorite Songs | The Weezer Song Ranking Project',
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
        {/* The maintenance gate wraps the provider itself: when
            the backend is restricted it renders its screen
            INSTEAD of the app, and the app never mounts. When
            open (or still probing) it renders children as-is. */}
        <MaintenanceGate>
          <WeezerProvider>{children}</WeezerProvider>
        </MaintenanceGate>
      </body>
    </html>
  );
}
