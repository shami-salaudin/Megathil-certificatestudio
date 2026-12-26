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
  const maybeBlobsEvent = event as unknown as {
    blobs?: string;
    headers?: Record<string, string | undefined>;
  };

  if (maybeBlobsEvent && typeof maybeBlobsEvent.blobs === 'string' && maybeBlobsEvent.blobs) {
    const lowerHeaders: Record<string, string> = {};
    Object.entries(maybeBlobsEvent.headers || {}).forEach(([k, v]) => {
      if (typeof v === 'string') lowerHeaders[k.toLowerCase()] = v;
    });
    try {
      connectLambda({
        blobs: maybeBlobsEvent.blobs,
        headers: lowerHeaders,
      });
    } catch (err) {
      console.error('Failed to connect Netlify Blobs context:', err);
    }
  }

  const response = await sls(event, context);
  return response as unknown as HandlerResponse;
};
