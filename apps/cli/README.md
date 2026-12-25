# Spellseed

**Your language is not a spelling mistake.**

Spellseed helps speakers of a language that has no spell checker to grow one, from texts they already have. It reads the
texts, asks about the words it is unsure of, learns endings from examples, measures how well the result does on text it has
never seen, and makes files to install in LibreOffice, Firefox and other programs, or one page that works in any browser.

Everything happens on your computer. Nothing is sent anywhere, and it works without the internet.

## Begin

    npx spellseed app

This opens the app in your browser. To keep the program, install it with `npm install --global spellseed`. It needs
Node.js 22 or newer. There are also programs for Linux and Windows that need nothing else.

## On the command line

    spellseed example talori
    spellseed status talori
    spellseed teach talori tala talano talaka talan talashi talanoshi
    spellseed measure talori
    spellseed build talori

These commands play through the whole way with an invented language. With your own texts it begins like this:

    spellseed new welsh --language cy
    spellseed add welsh stories/*.txt

`spellseed --help` lists all commands. The guide is in the file `dist/CLI.md` of this package: a worked example from texts
to an installed dictionary, working in a team with git, automatic checks, and what to know on Windows.

## What it cannot do

It finds words by the spaces around them, so it does not suit languages that are written without spaces, such as Thai or
Khmer. It cannot tell a rare word from a typing mistake by itself: people decide. And it can only know what your texts and
your answers tell it. The report card says how much that is, also when it is not much.

## Licence

Apache-2.0. The licences of the work by other people in it, among them Hunspell, are in `dist/THIRD-PARTY-LICENCES.txt`.
