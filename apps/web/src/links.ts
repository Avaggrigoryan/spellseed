/**
 * Where the source code lives. Set when building: VITE_SOURCE_URL=https://… npm run build:web
 * Without it the app shows no links to the source instead of broken ones.
 */
export const SOURCE_URL = (import.meta.env.VITE_SOURCE_URL ?? '').replace(/\/$/, '');
