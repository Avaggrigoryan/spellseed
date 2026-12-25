import { readFileSync } from 'node:fs';

/**
 * The headers that Vercel and Netlify are told to send, read from vercel.json and netlify.toml. They understand only
 * what these two files use: whole paths, and "everything below".
 */

const read = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');

function fits(pattern) {
  const beginning = /^(.*)(?:\(\.\*\)|\*)$/.exec(pattern)?.[1];
  if (/[*():\\]/.test(beginning ?? pattern)) throw new Error(`scripts/site/headers.mjs does not understand the path ${pattern}`);
  return (path) => (beginning === undefined ? path === pattern : path.startsWith(beginning));
}

const SOURCES = {
  vercel: () => JSON.parse(read('vercel.json')).headers.map(({ source, headers }) => [source, headers.map(({ key, value }) => [key, value])]),
  netlify: () => read('netlify.toml').split('[[headers]]').slice(1).map((block) => {
    const [, path] = /^\s*for = "(.*)"$/m.exec(block);
    return [path, [...block.slice(block.indexOf('[headers.values]')).matchAll(/^\s*([\w-]+) = "(.*)"$/gm)].map(([, key, value]) => [key, value])];
  }),
};

export const HOSTS = Object.keys(SOURCES);

/** A function from a path to its headers. Two rules that set the same header are a mistake: the services treat them differently. */
export function headersOf(host) {
  const rules = SOURCES[host]().map(([pattern, headers]) => ({ matches: fits(pattern), headers }));
  return (path) => {
    const all = rules.filter(({ matches }) => matches(path)).flatMap(({ headers }) => headers);
    const twice = all.find(([key], index) => all.findIndex(([other]) => other.toLowerCase() === key.toLowerCase()) !== index);
    if (twice) throw new Error(`${host}: ${path} gets the header ${twice[0]} twice`);
    return Object.fromEntries(all);
  };
}
