import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { scaleRangeError, type ScaleRange } from '@/lib/scaleSettings';

export async function GET() {
  try {
    const [data] = await query<ScaleRange>('SELECT scale_min, scale_max FROM scale_settings WHERE singleton = TRUE');
    return NextResponse.json({ data: data ?? { scale_min: null, scale_max: null } });
  } catch (error) {
    console.error('Error loading scale settings:', error);
    return NextResponse.json({ error: 'Failed to load scale settings' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || !('scale_min' in body) || !('scale_max' in body)
    || Object.keys(body).some((key) => key !== 'scale_min' && key !== 'scale_max')) {
    return NextResponse.json({ error: 'Provide scale_min and scale_max only; use null for both to clear the range' }, { status: 400 });
  }
  const error = scaleRangeError(body);
  if (error) return NextResponse.json({ error }, { status: 400 });
  try {
    const [data] = await query<ScaleRange>(
      `INSERT INTO scale_settings (scale_min, scale_max) VALUES ($1, $2)
       ON CONFLICT (singleton) DO UPDATE SET scale_min = EXCLUDED.scale_min, scale_max = EXCLUDED.scale_max
       RETURNING scale_min, scale_max`,
      [body.scale_min, body.scale_max],
    );
    return NextResponse.json({ message: 'Scale settings saved successfully', data });
  } catch (error) {
    console.error('Error saving scale settings:', error);
    return NextResponse.json({ error: 'Failed to save scale settings' }, { status: 500 });
  }
}
