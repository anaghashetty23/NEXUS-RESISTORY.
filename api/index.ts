/**
 * @fileoverview Vercel Serverless Function entry point (`/api/index.ts`).
 * Routes all `/api/*` requests in Vercel production deployments without requiring
 * long-running processes or persistent WebSockets.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleApiRequest } from '../src/server/apiRouter';

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  if (chunks.length === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export default async function handler(
  req: IncomingMessage & { body?: unknown; url?: string },
  res: ServerResponse
) {
  const url = new URL(req.url || '/api/health', 'http://localhost');
  const body =
    req.method && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())
      ? await readJsonBody(req)
      : {};

  const result = await handleApiRequest({
    method: req.method || 'GET',
    path: url.pathname,
    body,
  });

  res.statusCode = result.status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(result.body));
}
