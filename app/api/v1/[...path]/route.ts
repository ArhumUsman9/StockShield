import { NextRequest, NextResponse } from 'next/server';
import { ensureBackendReady } from '@/lib/backend-supervisor';

const MAX_BODY_BYTES = 1_048_576; // 1 MiB

function isAllowedOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const host = req.headers.get('host');
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  try {
    const originHost = new URL(origin).host;
    if (host && originHost === host) return true;
    if (forwardedHost && originHost === forwardedHost) return true;
    const appUrl = process.env.APP_URL;
    if (appUrl && originHost === new URL(appUrl).host) return true;
  } catch {
    return false;
  }
  return false;
}

async function forwardRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const method = req.method.toUpperCase();

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !isAllowedOrigin(req)) {
    return NextResponse.json(
      { detail: 'Cross-origin state-changing request rejected.' },
      { status: 403 }
    );
  }

  const contentLengthRaw = req.headers.get('content-length');
  if (contentLengthRaw && Number(contentLengthRaw) > MAX_BODY_BYTES) {
    return NextResponse.json(
      { detail: 'Request payload exceeds maximum allowed size.' },
      { status: 413 }
    );
  }

  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? await req.arrayBuffer() : undefined;
  if (body && body.byteLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { detail: 'Request payload exceeds maximum allowed size.' },
      { status: 413 }
    );
  }

  if (['POST', 'PUT', 'PATCH'].includes(method) && body && body.byteLength > 0) {
    const contentType = (req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (contentType !== 'application/json') {
      return NextResponse.json(
        { detail: 'Unsupported Media Type. Expected application/json.' },
        { status: 415 }
      );
    }
  }

  const backendBase = await ensureBackendReady();
  const { path } = await context.params;
  const subPath = path.map((seg) => encodeURIComponent(seg)).join('/');
  const query = req.nextUrl.search || '';
  const targetUrl = `${backendBase}/api/v1/${subPath}${query}`;

  const headers = new Headers();
  const auth = req.headers.get('authorization');
  if (auth) headers.set('authorization', auth);
  const contentType = req.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const accept = req.headers.get('accept');
  if (accept) headers.set('accept', accept);
  const idempotencyKey = req.headers.get('idempotency-key');
  if (idempotencyKey) headers.set('idempotency-key', idempotencyKey);
  const requestId = req.headers.get('x-request-id');
  if (requestId) headers.set('x-request-id', requestId);

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body: hasBody && body && body.byteLength > 0 ? body : undefined,
      cache: 'no-store',
    });

    const respHeaders = new Headers();
    for (const key of [
      'content-type',
      'content-disposition',
      'x-stockshield-s3-url',
      'retry-after',
      'x-request-id',
    ]) {
      const value = upstream.headers.get(key);
      if (value) respHeaders.set(key, value);
    }
    respHeaders.set('x-content-type-options', 'nosniff');
    respHeaders.set('cache-control', 'no-store');

    const payload = await upstream.arrayBuffer();
    return new NextResponse(payload, {
      status: upstream.status,
      headers: respHeaders,
    });
  } catch {
    return NextResponse.json(
      { detail: 'StockShield Python API service is unreachable.' },
      { status: 502 }
    );
  }
}

export async function GET(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return forwardRequest(req, context);
}

export async function POST(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return forwardRequest(req, context);
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return forwardRequest(req, context);
}

export async function PUT(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return forwardRequest(req, context);
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return forwardRequest(req, context);
}
