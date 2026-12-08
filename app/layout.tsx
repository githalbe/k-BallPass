import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Black_Han_Sans, IBM_Plex_Mono, IBM_Plex_Sans_KR } from 'next/font/google';
import './globals.css';

const blackHan = Black_Han_Sans({ weight: '400', subsets: ['latin'], variable: '--font-black-han', display: 'swap' });
const plexMono = IBM_Plex_Mono({ weight: ['400', '500'], subsets: ['latin'], variable: '--font-plex-mono', display: 'swap' });
const plexSans = IBM_Plex_Sans_KR({ weight: ['400', '600'], subsets: ['latin'], variable: '--font-plex-sans', display: 'swap' });

export const metadata: Metadata = {
  title: 'K-차지샷 · K-CHARGE SHOT',
  description: '누르고 있는 만큼 힘을 모았다가, 떼는 순간 공을 쏘아 과녁을 맞히는 게임입니다.',
  // 아이콘(app/icon.svg)은 Next 가 알아서 붙인다
  appleWebApp: { capable: true, title: 'K-차지샷' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#070A12',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" className={`${blackHan.variable} ${plexMono.variable} ${plexSans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
