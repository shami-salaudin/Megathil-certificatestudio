import { connectLambda } from '@netlify/blobs';
import type { Handler, HandlerContext, HandlerEvent, HandlerResponse } from '@netlify/functions';
import serverless from 'serverless-http';
import { createStudioApp } from '../../server/app';

const app = createStudioApp();
const sls = serverless(app);

export const handler: Handler = async (
  event: HandlerEvent,
  context: HandlerContext
): Promise<HandlerResponse> => {
  try {
    const maybeBlobsEvent = event as unknown as { blobs?: string; headers?: Record<string, string> };
    if (maybeBlobsEvent && maybeBlobsEvent.blobs) {
      connectLambda(maybeBlobsEvent as Parameters<typeof connectLambda>[0]);
    }
  } catch {
    // Ignore if blobs payload is absent in local lambda emulation
  }
  const response = await sls(event, context);
  return response as unknown as HandlerResponse;
};
