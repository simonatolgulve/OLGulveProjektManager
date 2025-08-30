import { test as teardown } from '@playwright/test';

teardown('cleanup', async ({ }) => {
  // Cleanup code if needed
  console.log('Running cleanup');
});