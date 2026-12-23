import { handleSchedule } from '@vercel/schedules';
import server from '../../server.js';

export const POST = handleSchedule(async (metadata) => {
  const result = await server.runDailyAutomation(metadata);
  console.log('PaddyLedger daily automation:', JSON.stringify(result));
});
