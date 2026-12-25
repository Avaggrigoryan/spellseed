# Spellseed on the command line

`spellseed` does everything the app does, in a terminal: it reads texts, lists the words it has a question about, learns
endings, measures the result, and writes a dictionary you can install. Nothing leaves your computer.

If you have never used a terminal, you do not need one. Type `spellseed app`, or double-click `spellseed.exe` on Windows,
and work in your browser. You can change over at any time: the app saves a project as one `.spellseed` file, and all
commands here open such a file.

- [Install it](#install-it)
- [From texts to a dictionary in LibreOffice](#from-texts-to-a-dictionary-in-libreoffice)
- [Answer words in a spreadsheet](#answer-words-in-a-spreadsheet)
- [Texts that must not be passed on](#texts-that-must-not-be-passed-on)
- [Work in a team](#work-in-a-team)
- [Work in a team with git](#work-in-a-team-with-git)
- [Automatic checks](#automatic-checks)
- [Look at a dictionary you already have](#look-at-a-dictionary-you-already-have)
- [On Windows](#on-windows)
- [For scripts](#for-scripts)
- [All commands](#all-commands)

## Install it

**One file, nothing else needed.** Unpack `spellseed-…-linux-x64.tar.gz` or `spellseed-…-windows-x64.zip` (`arm64` for
computers with an ARM processor). On Linux, start it with `./spellseed` in that folder, or copy it to a folder your shell
searches, such as `~/.local/bin`. On Windows, type `.\spellseed` in that folder. `SHA256SUMS.txt` has a checksum for each
download.

**With Node.js 22 or newer.** `npm install --global spellseed`

From here on, every command begins with just `spellseed`.

## From texts to a dictionary in LibreOffice

This example can be typed exactly as it stands. It uses Talori, an invented language that comes with the program, so that
you can try everything without texts of your own.

First, get some texts. This makes a project with six of them in `play/texts`. We only want its texts, as if they were your
own stories, minutes and songs:

```
spellseed example play
```

Make a project for the language. The tag is the code of your language, such as `cy` or `az-Arab`. Languages without a code
get one that begins with `mis-x-`, as here:

```
spellseed new talori --language mis-x-talori --name Talori --title "Talori spelling" --author "Your Name" --licence CC-BY-4.0
```

Add the texts. You can name files (`.txt`, `.docx`, `.odt`, `.html`, subtitles and others) or a whole folder:

```
spellseed add talori play/texts
```

See what is there:

```
spellseed status talori
```

There are 1,217 different words. More than half of them were seen three times or more and have nothing odd about them, so
they are accepted without asking. The others wait for an answer. `status` also names what looks strange in the texts, such as
a page header that repeats or a passage in English, and how to leave it out.

Teach the program an ending. Write one word you know well, and the forms it takes:

```
spellseed teach talori tala talano talaka talan talashi talanoshi
```

It answers with other words of the texts that seem to behave the same way. Nothing is accepted yet. Read the list. If it
is right, accept it. If a word does not belong, name it with `--except`:

```
spellseed teach talori tala --accept-similar
```

Now it knows all forms of those words, also the ones that occur in no text. Then it shows words it is not sure about. Name
the ones that take the same endings with `--also`, the others with `--except`. Every answer makes it surer about the rest:

```
spellseed teach talori tala --also skolu,festa,milku --except lisu
```

Next, the words that wait. The most useful come first, each with the sentence it stands in:

```
spellseed words talori
```

For more than a handful, [use a spreadsheet](#answer-words-in-a-spreadsheet) or the app. When you have had enough for today,
see how good the dictionary is by now:

```
spellseed measure talori
```

Texts are held back in turn to find out how many of their words a dictionary made from the rest would know. It is a draft
as long as it knows fewer than 90 of 100 words. Low numbers are normal in the beginning. More text helps, and so do
endings and answers.

Make the files:

```
spellseed build talori
```

They are in `talori/dist`, each with a line that says what it is for. The one that ends in `.oxt` is for LibreOffice:

1. In LibreOffice, open **Tools > Extensions**, choose **Add**, and pick this file.
2. Close LibreOffice completely and start it again.
3. Open a text and select it with Ctrl+A.
4. Open **Format > Character**, look for the language under "Western", and choose Talori. Languages in Arabic or Hebrew
   letters stand under "Complex", Chinese, Japanese and Korean under "Asian".
5. Switch on **Tools > Automatic Spell Checking**.

To pass the dictionary on, send the same file, or the one that ends in `.html`: a page that checks spelling by itself in any
browser.

## Answer words in a spreadsheet

Write the open words into a table, for Excel, LibreOffice Calc or any other spreadsheet:

```
spellseed words talori --export words.csv --limit 200
```

Fill in the column `answer`, save the table as CSV again (in Excel as "CSV UTF-8"), and read it back:

```
spellseed words talori --import words.csv
```

| Column | What is in it | Yours to fill in |
| --- | --- | --- |
| `word` | the word | no |
| `count` | how often it occurs in the texts | no |
| `why` | why the program asks about it. It does not say that the word is wrong | no |
| `sentence` | one sentence it stands in. Empty if the word is only in [private texts](#texts-that-must-not-be-passed-on) | no |
| `answer` | `yes`: it belongs into the dictionary. `no`: it does not. `later`: put it off. `open`: take an earlier answer back | yes |
| `correction` | for `no`: the right spelling. It is accepted at the same time, and offered as a suggestion | yes |
| `note` | anything you want to remember | yes |

Rows without an answer stay open, so several people can fill in parts of the same table. A row with a correction and no
answer counts as `no`. Columns may be moved, and all but `word` and `answer` left out. To take a correction or a note away,
empty its cell; a table without that column leaves them as they are. If a row cannot be understood, the others are used all
the same, that row is named, and the command ends with exit code 1. A word that begins with a sign such as `-` or `=` has a
backslash in front, so that the spreadsheet does not take it for a formula. It is taken off again.

`--export words.tsv` writes a table with tabs instead of commas. `--yes` and `--no` export the words that have an answer
already. `--by "Your Name"` writes a name next to the answers; without it, nobody is named.

A whole list of words that are right, one per line, goes in with `--accept`, the `.dic` file of another dictionary as well:

```
spellseed words welsh --accept names.txt
```

`--reject` refuses all words of a list. Words that had this answer before keep their correction, their note and the name of
whoever gave it, so the same list can be used again after it has grown.

## Texts that must not be passed on

With `--private`, a text is counted, but it is not stored in the project:

```
spellseed add welsh letters.docx --private --permission "Ask the family first"
```

**The words of the text are still in the project**, with their counts, in `counts.tsv`. Names of people can be among them.
Whoever may not see the names may not see the project either.

The title, author and licence of the text are also named in the dictionaries that `build` makes, because the words come
from there. What `--permission` says is only in the project.

Commands that look at sentences need the text again. Only somebody who has the file can run them. It is recognised by its
content:

```
spellseed measure welsh --text letters.docx
```

A table made with `words --export --text letters.docx` has the words of that text, but not its sentences, because such
tables are passed round. If only people see the table who may read the text, `--private-sentences` puts them in.

`spellseed copy welsh welsh.spellseed --without-texts` leaves all texts out of a copy.

## Work in a team

The simple way is to send files around. Everybody works on a copy, and one person brings them together:

```
spellseed copy welsh welsh.spellseed
spellseed merge welsh welsh-from-mair.spellseed
```

The first command makes the one file to send. The second puts Mair's texts, answers and endings into your project. If you
still have the version you both started from, name it first. Then things that one of you took out stay out:

```
spellseed merge last-week.spellseed welsh welsh-from-mair.spellseed
```

When you say yes to a word and Mair says no, neither of you is overruled. The word is left open, both answers are kept, and
the command ends with exit code 1. See what there is to settle:

```
spellseed settle welsh
```

Then talk about it, and answer with the number of the question and the letter of the answer:

```
spellseed settle welsh 1a 2b
```

Settled questions are remembered, so merging the same copy again does not bring them back.

## Work in a team with git

A project folder is made of small text files with one word per line, so that git shows what really changed. git needs to be
told how to bring them together, otherwise it would leave its conflict marks in the middle of a table.

Put these lines into the file `.gitattributes` in the top folder of the repository:

```
spellseed.json merge=spellseed text eol=lf
words.tsv merge=spellseed text eol=lf
counts.tsv merge=spellseed text eol=lf
differences.json merge=spellseed text eol=lf
report.json merge=spellseed text eol=lf
**/patterns/*.json merge=spellseed text eol=lf
**/patterns/*.tsv merge=spellseed text eol=lf
**/texts/*.txt -text
*.spellseed merge=spellseed -text -diff
```

Everybody in the team types these two lines once, in their copy of the repository. git does not take over such settings by
itself, because they start a program:

```
git config merge.spellseed.name "Spellseed"
git config merge.spellseed.driver "spellseed merge --path %P %O %A %B"
```

The files that `build` makes need not be in the repository. Put `dist/` into `.gitignore`.

Now `git merge` and `git pull` bring the work together word by word. If two people disagree, git stops as it does for every
conflict. The files are whole all the same, with no conflict marks in them, and a word with two answers has a line for each.
Settle it, and commit:

```
spellseed settle welsh 1a
git add welsh
git commit
```

Good to know:

- When both of you changed the same setting, such as the title, one of the two is kept, and git shows what the other was.
  Correct it in `spellseed.json` if the wrong one was kept.
- The report card belongs to one state of the project. After a merge, `spellseed status welsh` says that it is out of date.
  Run `spellseed measure welsh` and commit the new one.
- When both taught new forms for the same word, git stops too and names the table to look at.
- Without the two `git config` lines, git merges by lines. If it leaves conflict marks, Spellseed says which file it
  cannot read.
- A single `.spellseed` file in a repository works as well, and is merged as a whole. But git cannot show what changed in it.

## Automatic checks

These commands end with exit code 1 when something is wrong, which stops most automatic checks:

| Command | Ends with 1 when |
| --- | --- |
| `spellseed status welsh` | a part of the project is damaged |
| `spellseed measure welsh --no-save --min-grade usable` | the grade is below the one you name: `draft`, `usable` or `strong` |
| `spellseed lint cy.aff cy.dic` | the dictionary has errors. With `--strict`, also for warnings |

On GitHub, a file `.github/workflows/dictionary.yml` like this checks every change and keeps the finished files:

```yaml
name: Dictionary
on: [push, pull_request]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm install --global spellseed@1
      - run: spellseed status welsh
      - run: spellseed measure welsh --no-save --min-grade usable
      - run: spellseed build welsh --out files
      - run: spellseed lint files/cy.aff files/cy.dic
      - uses: actions/upload-artifact@v4
        with:
          name: dictionary
          path: files
```

Leave `--min-grade` out until your dictionary has reached a grade for the first time. The same project gives the same files,
byte for byte, on the same day. To get the same bytes on any day, set `SOURCE_DATE_EPOCH` to a fixed time.

## Look at a dictionary you already have

Any Hunspell dictionary can be checked, wherever it is from. These two files were made in the example above:

```
spellseed lint talori/dist/mis-x-talori.aff talori/dist/mis-x-talori.dic
spellseed audit talori/dist/mis-x-talori.aff talori/dist/mis-x-talori.dic play/texts
```

`lint` looks for mistakes in the files, such as rules that can never apply. `audit` runs the real Hunspell over a text and
counts the words it would underline. Use a text the dictionary was not made from, otherwise the result looks too good, as it
does here. To repair a dictionary, use the app.

## On Windows

- Double-click `spellseed.exe` to start the app. In cmd.exe or PowerShell, `.\spellseed` shows the help.
- Windows may say that it does not know this program, because it is not signed.
- `\` and `/` both work in paths. `texts\*.txt` works too.
- If letters look like boxes in the window, its font does not have them. The files are right all the same. Windows Terminal
  shows more scripts than the old console window.
- `spellseed … > file.txt` may spoil letters in Windows PowerShell and in PowerShell before 7.4, because they read what
  programs print in an old way. Use `--export` or `--json` instead. cmd.exe and newer versions of PowerShell do not do this.
- If a file is open in Excel, it cannot be replaced. Spellseed waits a moment, then says so, and leaves the project as it was.

## For scripts

`--json` prints the result of any command as JSON, errors too: `{ "error": { "message", "hint" } }`. Messages for people go
to standard error when something fails.

| Exit code | Meaning |
| --- | --- |
| 0 | fine |
| 1 | done, and there is something to look at: a grade that was not reached, errors in a dictionary, copies that disagree, rows that could not be used |
| 2 | the command was not understood, or a file or project is not there |
| 3 | it did not work: a damaged file, a full disk, or a mistake in the program |

`-` stands for standard input after `--accept` and `--reject`, and for standard output after `--export`.

| Variable | What it does |
| --- | --- |
| `NO_COLOR` | no bold and no colour. Without a terminal there are none anyway |
| `SOURCE_DATE_EPOCH` | seconds since 1970, used as today's date |
| `SPELLSEED_DEBUG=1` | shows where in the program an error happened |

A project is written whole or not at all. If the power goes while a folder is being saved, the next command finishes the job.
Commands that save the same project at the same time wait for each other. If the project has changed since a command read it,
that command saves nothing, says so and ends with exit code 3. Run it again.
What the files of a project contain is described in
`spec/project-format.md` in the source code of Spellseed.

## All commands

| | |
| --- | --- |
| `app` | open the app in your browser |
| `example <project>` | make a project to play with |
| `new <project> --language <tag>` | make an empty project. A name that ends in `.spellseed` makes one file instead of a folder |
| `add <project> <files...>` | add texts |
| `status <project>` | how far it is, and what to do next |
| `words <project>` | list words, export and import tables, accept and refuse lists |
| `teach <project> [<word> <forms...>]` | teach endings. Without a word, see which ones the texts suggest |
| `measure <project>` | how well it will do on new text |
| `build <project>` | make the files to install |
| `copy <project> <new>` | from a folder to one file, or back |
| `merge [<base>] <ours> <theirs>` | bring two copies together |
| `settle <project> [<answers...>]` | settle what two copies disagree about |
| `audit <file.aff> <file.dic> <texts...>` | try any dictionary on a text |
| `lint <file.aff> <file.dic>` | look for mistakes in a dictionary |

`spellseed <command> --help` explains each of them with all its options.
