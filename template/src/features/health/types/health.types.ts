// The report of the Health slice of the backend, `StatusResource` in the Laravel and Symfony packs.
export type HealthStatus = {
  app: string;
  environment: string;
  database_reachable: boolean;
};

// The API wraps the report in `data`. The services unwrap it (DESIGN-006).
export type HealthResponse = {
  data: HealthStatus;
};
