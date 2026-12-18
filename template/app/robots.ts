import type { MetadataRoute } from 'next';

import { IS_PRODUCTION_SITE } from '@/lib/env';
import { generateRobotsTxt } from '@/lib/metadata';

export default function robots(): MetadataRoute.Robots {
  return generateRobotsTxt(IS_PRODUCTION_SITE);
}
