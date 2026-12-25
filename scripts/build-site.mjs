/**
 * Builds the web app for a website into apps/web/dist, on GitHub, Vercel, Netlify or at home:
 *
 *     npm run build:site
 *
 * It is the same as `npm run build:web`, and also finds out where the source code lives, for the links at the foot
 * of the page. VITE_SOURCE_URL says it directly. Without it, the service that runs the build knows. If nobody knows,
 * the links are left out.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function sourceUrl({ VITE_SOURCE_URL, GITHUB_SERVER_URL, GITHUB_REPOSITORY, VERCEL_GIT_PROVIDER, VERCEL_GIT_REPO_OWNER, VERCEL_GIT_REPO_SLUG, REPOSITORY_URL }) {
  if (VITE_SOURCE_URL) return VITE_SOURCE_URL;
  if (GITHUB_REPOSITORY) return `${GITHUB_SERVER_URL ?? 'https://github.com'}/${GITHUB_REPOSITORY}`;
  if (VERCEL_GIT_PROVIDER === 'github' && VERCEL_GIT_REPO_OWNER && VERCEL_GIT_REPO_SLUG) return `https://github.com/${VERCEL_GIT_REPO_OWNER}/${VERCEL_GIT_REPO_SLUG}`;
  // Netlify. An address with a name or a password in it is not for a public page.
  const [, address] = /^(https:\/\/[^@\s]+?)(?:\.git)?\/?$/.exec(REPOSITORY_URL ?? '') ?? [];
  return address ?? '';
}

const url = sourceUrl(process.env);
console.log(url ? `The page will link to ${url}` : 'VITE_SOURCE_URL is not set, so the page will not link to the source code.');
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const { status, error } = spawnSync(process.execPath, [vite, 'build'], {
  cwd: fileURLToPath(new URL('../apps/web', import.meta.url)), stdio: 'inherit', env: { ...process.env, VITE_SOURCE_URL: url },
});
if (error) throw error;
process.exitCode = status ?? 1;
