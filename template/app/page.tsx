import { redirect } from 'next/navigation';

import { ROUTES } from '@/constants/routes';

// The template ships one page, the health sample. A product replaces this redirect with its home page.
export default function HomePage() {
  redirect(ROUTES.health);
}
