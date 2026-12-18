import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vite-plus/test';

// `src/lib/env.ts` throws without the API address. Tests get the value of .env.example.
process.env.NEXT_PUBLIC_API_BASE_URL ??= 'http://localhost:8000';

afterEach(() => {
  cleanup();
});
