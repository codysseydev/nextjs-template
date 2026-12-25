import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { PAGE_CONTAINER } from '@/constants/layout';
import product from '@/constants/product.json';
import { IS_PRODUCTION_SITE, SITE_URL } from '@/lib/env';
import { generateRobotsMetadata } from '@/lib/metadata';
import { QueryProvider } from '@/providers/QueryProvider';

import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: product.name, template: `%s | ${product.name}` },
  description: product.pitch,
  robots: generateRobotsMetadata(IS_PRODUCTION_SITE),
};

// The one `<main>` of every page (UI-015). A page and a nested layout never add their own.
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <QueryProvider>
          <main className={PAGE_CONTAINER}>{children}</main>
        </QueryProvider>
      </body>
    </html>
  );
}
