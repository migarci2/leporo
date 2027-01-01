import { courses } from '../../reader/bundles';

export function GET() {
  return new Response(courses, { headers: { 'Content-Type': 'text/javascript' } });
}
