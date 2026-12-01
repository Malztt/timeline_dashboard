import type { Metadata } from 'next';
import { Sarabun } from 'next/font/google';
import './globals.css';

const sarabun = Sarabun({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sarabun',
  display: 'swap',
});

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
    <html lang="th" className={sarabun.variable}>
      <body className="font-sans antialiased bg-slate-100 text-slate-900 min-h-screen">
        {children}
      </body>
    </html>
  );
}
