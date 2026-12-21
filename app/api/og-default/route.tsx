// app/api/og-default/route.tsx
// The site's DEFAULT share-preview image (1200×630), used for plain
// rankingweezer.com links (layout.tsx metadata). Branded, no personal
// data. The PERSONALIZED share-card generator lives at /api/og and is
// only for /share links carrying a ?data= payload — it must not be the
// site default (with no data it renders placeholder text).
import { ImageResponse } from '@vercel/og';

export const runtime = 'edge';

// The flying-W path, same mark as FlyingWIcon in components/SharedUI.tsx.
const FLYING_W_PATH =
  'M 0,0 L 240,0 L 330,260 L 500,150 L 670,260 L 760,0 L 1000,0 L 1000,65 L 870,65 L 870,125 L 960,125 L 960,190 L 760,190 L 630,540 L 500,310 L 370,540 L 240,190 L 40,190 L 40,125 L 130,125 L 130,65 L 0,65 Z';

export async function GET() {
  try {
    return new ImageResponse(
      (
        <div
          style={{
            height: '100%',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#0072CE',
            color: 'white',
            fontFamily: 'sans-serif',
            padding: '48px 64px',
            position: 'relative',
          }}
        >
          {/* The header lockup: white tile, blue W — the same
              mark the site header carries (Mark, Dec 20, 2026:
              the share card moves to Ranking Weezer). */}
          <div
            style={{
              display: 'flex',
              backgroundColor: '#ffffff',
              borderRadius: '44px',
              padding: '30px 38px',
              marginBottom: '38px',
            }}
          >
            <svg
              width={300}
              height={165}
              viewBox="0 0 1000 550"
              fill="#0072CE"
            >
              <path d={FLYING_W_PATH} />
            </svg>
          </div>

          {/* Site name */}
          <div
            style={{
              fontSize: 96,
              fontWeight: 900,
              color: '#ffffff',
              letterSpacing: '-1.5px',
              textAlign: 'center',
              lineHeight: 1.02,
              display: 'flex',
            }}
          >
            Ranking Weezer
          </div>

          {/* Supporting line */}
          <div
            style={{
              fontSize: 31,
              fontWeight: 600,
              color: 'rgba(255,255,255,0.92)',
              textAlign: 'center',
              marginTop: '26px',
              display: 'flex',
            }}
          >
            Rank all 218 Weezer songs — and see if you can get back to the shack.
          </div>

          {/* Footer */}
          <div
            style={{
              position: 'absolute',
              bottom: 34,
              fontSize: 21,
              fontWeight: 900,
              color: '#FFC72C',
              letterSpacing: '4px',
              display: 'flex',
            }}
          >
            RANKINGWEEZER.COM
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
      }
    );
  } catch (e: any) {
    return new Response('Failed to generate image', { status: 500 });
  }
}
