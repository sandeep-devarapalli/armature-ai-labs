import { courseHostingAssets } from '../../scripts/courses/release-config.mjs';

it('serves the course administration page when its address is opened directly', () => {
  const rules = courseHostingAssets('https://example.supabase.co')['_redirects'].trim().split('\n').map(line => line.split(' '));
  expect(rules).toContainEqual(['/admin/courses', '/', '200']);
  // Only known app paths are rewritten; anything else still gets the 404 page.
  expect(rules.every(([from]) => from.startsWith('/admin/courses') && !from.includes('*'))).toBe(true);
});
