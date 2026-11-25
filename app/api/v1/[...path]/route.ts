import { NextRequest, NextResponse } from 'next/server';

const BACKEND_BASE = (process.env.BACKEND_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

async function forwardRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const subPath = path.join('/');
  const query = req.nextUrl.search || '';
  const targetUrl = `${BACKEND_BASE}/api/v1/${subPath}${query}`;

  const headers = new Headers();
  const auth = req.headers.get('authorization');
  if (auth) headers.set('authorization', auth);
  const contentType = req.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const accept = req.headers.get('accept');
  if (accept) headers.set('accept', accept);

  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? await req.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body: hasBody && body && body.byteLength > 0 ? body : undefined,
      cache: 'no-store',
    });

    const respHeaders = new Headers();
    const upstreamContentType = upstream.headers.get('content-type');
    if (upstreamContentType) respHeaders.set('content-type', upstreamContentType);
    const contentDisposition = upstream.headers.get('content-disposition');
    if (contentDisposition) respHeaders.set('content-disposition', contentDisposition);
    const s3Header = upstream.headers.get('x-stockshield-s3-url');
    if (s3Header) respHeaders.set('x-stockshield-s3-url', s3Header);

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
