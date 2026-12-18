// Every path of the backend API (DATA-044). A path with a value is a function that encodes it (DATA-048).
export const API_ROUTES = {
  // The Laravel pack (Sanctum) and the Symfony pack both serve the health report here.
  health: { status: '/api/health/status' },
  // Sanctum's CSRF cookie request, sent once after a CSRF failure (ACCESS-009).
  csrfCookie: '/sanctum/csrf-cookie',
} as const;
