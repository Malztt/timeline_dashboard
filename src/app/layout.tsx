import type { Metadata } from 'next';
import {
  IBM_Plex_Sans_Thai,
  Kanit,
  Noto_Sans_Thai,
  Prompt,
  Sarabun,
} from 'next/font/google';
import './globals.css';

const sarabun = Sarabun({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sarabun',
  display: 'swap',
});

const prompt = Prompt({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-prompt',
  display: 'swap',
});

const kanit = Kanit({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-kanit',
  display: 'swap',
});

const notoSansThai = Noto_Sans_Thai({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-sans-thai',
  display: 'swap',
});

const ibmPlexSansThai = IBM_Plex_Sans_Thai({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex-sans-thai',
  display: 'swap',
});

const fontVariableClasses = [
  sarabun.variable,
  prompt.variable,
  kanit.variable,
  notoSansThai.variable,
  ibmPlexSansThai.variable,
].join(' ');

export const metadata: Metadata = {
  title: 'Timeline Dashboard — แผนการสอบคัดเลือก (A3 Landscape)',
  description:
    'แดชบอร์ดวางแผนและพิมพ์ตาราง Timeline ประจำปีงบประมาณ 12 เดือน พอดี 1 หน้ากระดาษ A3 แนวนอน',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={fontVariableClasses}>
      <body className="font-sans antialiased bg-slate-100 text-slate-900 min-h-screen">
        {children}
      </body>
    </html>
  );
}
