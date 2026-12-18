import type { Metadata, MetadataRoute } from 'next';

type StaticPageMetadataInput = {
  title: string;
  description: string;
  // The page's own path. Next.js resolves it against `metadataBase` of the root layout.
  path: string;
  noindex?: boolean;
};

// Metadata of a page with no API content (UI-057). The title takes the ` | <Site name>` suffix from the title
// template of the root layout. The description is 120 to 155 characters.
export function generateStaticPageMetadata({
  title,
  description,
  path,
  noindex = false,
}: StaticPageMetadataInput): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    ...(noindex ? { robots: { index: false, follow: false } } : {}),
  };
}

// A build that is not the production site is noindex everywhere (UI-060).
export function generateRobotsMetadata(isProductionSite: boolean): Metadata['robots'] {
  return isProductionSite ? { index: true, follow: true } : { index: false, follow: false };
}

// The content of robots.txt, driven by the same flag as `generateRobotsMetadata`.
export function generateRobotsTxt(isProductionSite: boolean): MetadataRoute.Robots {
  return { rules: { userAgent: '*', ...(isProductionSite ? { allow: '/' } : { disallow: '/' }) } };
}
