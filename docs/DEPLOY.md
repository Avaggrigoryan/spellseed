# Putting the web app on a website

The app is a folder of finished files, `apps/web/dist`. There is no server program, no database and nothing to look after.
What people type stays in their browser. Whoever runs the website never sees it.

    npm ci
    npm run build:site

The folder works at the top of an address and in any folder below it. It has to be reached by `https://`, otherwise
browsers do not keep it for use without the internet. (`http://localhost` is fine, too.)

For one person or one room without internet, no website is needed: `spellseed app` serves the same app on one computer.

## Choose an address and keep it

Browsers keep projects by address. When the app moves, for example from `name.github.io/spellseed` to a domain of its own,
everybody finds an empty list there. Their projects are still at the old address, and they have to save them as files and
open them again at the new one. So decide on the address before you tell people about it.

## GitHub Pages

1. In the repository: **Settings > Pages > Build and deployment > Source: GitHub Actions**.
2. **Settings > Secrets and variables > Actions > Variables > New repository variable**: name `PAGES`, value `on`.
3. **Actions > Website > Run workflow**. The address stands in the finished run.

From then on, every push to `main` updates the website, when the short browser tests pass. Afterwards a browser opens the
new website, makes a dictionary there, and follows the links to the source code. To stop that, delete the
variable. Then the website only changes when you run the workflow yourself. In copies of the repository it never runs by
itself.

GitHub Pages cannot send headers of our choice. The content policy still holds for the page, because it is also written in
`index.html`. Missing are the policy for the background workers, the ban on showing the app inside other pages, and the
caching rules: GitHub decides how long files are kept. New versions still arrive whole, because the service worker asks
for each changed file anew.

## Vercel

Import the repository and deploy. `vercel.json` has the settings; leave the fields on the page as they are, with the top
folder of the repository as **Root Directory**.

## Netlify

Import the repository and deploy. `netlify.toml` has the settings.

## Any other web server

Copy `apps/web/dist` to it. Then see that it sends these headers:

| Files | Header | Why |
| --- | --- | --- |
| all | `Content-Security-Policy`, copied from `vercel.json` | the app can only load its own files and send nothing anywhere, and no other page can show it in a frame |
| all | `X-Content-Type-Options: nosniff` | browsers do not guess what a file is |
| all | `Referrer-Policy: no-referrer` | links to other pages do not say where somebody came from |
| all | `Cross-Origin-Opener-Policy: same-origin` | other pages get no hold on the window of the app |
| `assets/*` | `Cache-Control: public, max-age=31536000, immutable` | their names change with their content |
| `index.html`, `sw.js` and the folder itself | `Cache-Control: no-cache` | the browser asks each time whether there is a new version |

It must send `.js` files as `text/javascript`, otherwise browsers refuse them, and should send `.wasm` files as
`application/wasm`.

Some services lead from `/index.html` to `/`. The app copes with that.

There is no Docker image, because a container would only hold these files and a web server.

## The links to the source code

The app links to its source code when it knows where that is. On GitHub, on Netlify, and on Vercel with a repository from
GitHub, the build finds out. Everywhere else, and to name another address, set `VITE_SOURCE_URL` for the build, such as
`https://github.com/you/spellseed`.

## Try it before you publish

    npm run build:site
    SITE=vercel npm run e2e:site
    SITE=netlify npm run e2e:site

This serves the built folder with the headers from `vercel.json` or `netlify.toml`, and runs tests in Chromium against it,
among them the ones for working without a connection. It shows that the headers and the app get along. It does not show
that the service sends them, so look once after the first deployment:

    curl -sI https://your.address/ https://your.address/sw.js

The content policy stands in three files. `npm run check` fails when they differ.
