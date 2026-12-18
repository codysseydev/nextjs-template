import { defineCloudflareConfig } from '@opennextjs/cloudflare';
import r2IncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache';
import memoryQueue from '@opennextjs/cloudflare/overrides/queue/memory-queue';

// The incremental cache lives in R2, through the `NEXT_INC_CACHE_R2_BUCKET` binding of wrangler.jsonc, so a `revalidate`
// window refreshes a prerendered page without a deploy (https://opennext.js.org/cloudflare/caching).
// The bucket has to exist before the first deploy (see the README of the product).
//
// CF-006: the queue is never the `dummy` default. The memory queue revalidates through the WORKER_SELF_REFERENCE
// service binding and needs no Durable Object (CF-001). Do not use the Durable Object queue or tag cache.
export default defineCloudflareConfig({
  incrementalCache: r2IncrementalCache,
  queue: memoryQueue,
});
