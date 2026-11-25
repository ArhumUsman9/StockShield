import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import { QueryProvider } from '@/components/query-provider';
import { AuthProvider } from '@/lib/auth-context';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'StockShield — Protect Your Inventory. Prevent Your Losses.',
  description:
    'Enterprise inventory management, batch expiry monitoring, and stock loss detection platform.',
  openGraph: {
    title: 'StockShield — Protect Your Inventory. Prevent Your Losses.',
    description:
      'Enterprise inventory management, batch expiry monitoring, and stock loss detection platform.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'StockShield — Protect Your Inventory. Prevent Your Losses.',
    description:
      'Enterprise inventory management, batch expiry monitoring, and stock loss detection platform.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-[#F8FAFC] text-[#0B1C30] antialiased" suppressHydrationWarning>
        <QueryProvider>
          <AuthProvider>{children}</AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}

