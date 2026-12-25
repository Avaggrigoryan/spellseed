# From your texts to your spell checker

This guide is for people who speak and write a language that computers do not know: teachers, writers, people from a
community newspaper or a language class. You need a computer, a browser, and some texts. You do not need to know
anything about programming.

Words in **bold** are written like this in the app. The pictures show Talori, a language that was invented for this
purpose.

1. [Before you begin](#before-you-begin)
2. [Collect texts](#collect-texts)
3. [Agree on a spelling](#agree-on-a-spelling)
4. [Make the dictionary](#make-the-dictionary)
5. [Work as a group](#work-as-a-group)
6. [Pass it on](#pass-it-on)
7. [Keep it alive](#keep-it-alive)
8. [Questions](#questions)

## Before you begin

**See if there is a dictionary already.** Look in the extensions of LibreOffice and the add-ons of Firefox, and ask
people who work with your language. If there is one, helping its makers is worth more than starting again. Spellseed can
also open a dictionary and improve it: **Repair a dictionary you already have**, on the first page.

**See if Spellseed suits your language.** It finds words by the spaces between them, so it does not work for languages
written without spaces, such as Thai or Khmer. It is slow going for languages that put many parts together into one long
word. It works, but fewer words will be known. If somebody can describe the grammar of such a language, look at
[GiellaLT](https://giellalt.github.io).

**Play first.** Open the app and choose **Try it with an invented language**. You can try everything there, and nothing
can break. How to open the app is described in the [README](../README.md#start-it).

![The first page of the app: an article of the Universal Declaration of Human Rights in Yoruba, with a red line under every word, and below it the buttons "Start with my language" and "Try it with an invented language".](images/front.webp)

**What to expect.** The first result comes within minutes, and it will be a draft. It gets better with every text and
every answer, but not quickly. We cannot say how many hours or weeks it takes, because nobody has finished a real
project with Spellseed yet. It can be done in small pieces: ten minutes here, a class hour there.

## Collect texts

### What is good

Everything that people really wrote in the language, and that was read again by somebody before it was given out:

- school books, stories, a newspaper or a church bulletin
- minutes of meetings, notices, letters from the council
- songs, plays, proverbs, subtitles
- things your own group has written

**Different is better than long.** A dictionary made only from the Bible will not know the words of a football report.
Take texts by several people, about several things, old and new.

**More is better.** From about 5,000 words, which is some 20 pages, Spellseed can measure how good the dictionary is. In
[our tests](../bench/RESULTS.md) more text helped in every language, up to the longest one we had.

Texts with many mistakes do more harm than good. So do texts that a machine read from old printed pages and that nobody
corrected: it makes the same mistake again and again, and then the mistake looks like a common word.

Spellseed reads `.docx`, `.odt`, `.txt`, web pages, subtitles and a few others. It cannot read a PDF. Open it, copy the
text, and use **Paste text**.

### Whose text is it?

Before you use a text, ask three questions. This is no legal advice. The law is different from country to country, and
the custom of your community may ask for more than the law does.

**1. Who wrote it, and may you use it?** Most texts belong to the person who wrote them, for many years after their
death. Often a publisher has rights, too. Ask, and explain it simply:

> We would like to take the single words from your book for a spell checker. The text itself will not be in it. Your
> name and the title will be listed as a source, if you like.

Write down who said yes, and when. There is a place for it in the app: **Edit details**, then **Permission**.
That note stays in the project and is not in the dictionaries made from it. If people who use the dictionary have to know
something, write it into the **Description** under **Take it home**.

**2. Who told it?** When an elder tells a story and somebody writes it down, the story belongs to more than the one who
held the pen. Ask the person who told it, or the family. Tell them what will happen, in your language and not only on a
form: which words are taken, who will see them, that a dictionary that has been given out cannot be called back. Ask how
they want to be named, or whether they want to be named at all. A no is an answer, and so is silence. If they change
their mind later, remove the text. Its words that you have answered stay in the list until you take those answers back,
so look through them, too.

**3. Should it be here at all?** Some texts are not for everybody: ceremonies, prayers, songs that may only be sung at
certain times, names of the dead, stories that belong to one family. If you are not sure, ask those who look after them.
If the answer is no, or if nobody can say, **do not put the text in**. No setting is as safe as leaving it out.

Take the same care with private things: letters, messages, medical or legal papers, the exercise books of children. For
the work of children, ask their parents as well.

### What happens with a text in Spellseed

Your texts stay on your device. Nothing is sent anywhere. Others see only what you give them:

| You give away | What is in it |
| --- | --- |
| The finished dictionary | Single words. In most files also the titles, authors and licences of your texts, of those kept out as well. Never what you noted under **Permission** |
| The project, with texts | Everything: texts, words, answers, notes, and the names of those who answered if they gave one |
| The project, without texts | The same without the texts. All single words and how often they occur are still in it |

For a text that you may use but not pass on, choose **Edit details** and then **Keep this text out of shared files**.
The text is then in no file that you save. Keep a copy of it yourself, because it is not in your own saved project
either.

**Its single words stay in the project**, and its title too. Names of people can be among them. Look through the words
that are written with a capital letter, and keep out what should not be there: under **Words**, choose **All words**,
select them, and keep them out of the dictionary. The project file still holds them. If a name must not be in there at
all, take it out of the text before you put the text in, or give the project to nobody.

### Who owns the result?

You do, you who made it. Spellseed and the people behind it claim nothing.

"You" can be many people. Settle early, while it is easy, and write it down:

- **In whose name is it?** A person, a school, a language committee. Names go under **Take it home**, on the title page,
  but only of those who want to be named.
- **What may others do with it?** Without a licence nobody may legally pass the dictionary on. The app offers three
  common answers in plain words, from "everything, without asking" to "everything, as long as they name you and pass it
  on just as freely". All three also let companies use it. Some communities want that, so that the language gets into
  phones. Others do not. Then choose **Something else** and write your own condition. Programs such as LibreOffice will
  probably not include such a dictionary, but you can still pass it on yourselves.
- **Who may change it, and who decides when you do not agree?**

A licence cannot be taken back from those who have the file already. If you are not sure, choose nothing for now.

## Agree on a spelling

A spell checker takes sides. Whatever is in it looks right, and everything else gets a red line. For a language with
several ways of writing, that is a serious matter, and no program can decide it.

**If there is an official spelling** that people accept, take it, and write its name into the description.

**If there are several**, you can:

- make one dictionary for each, with a clear name, such as "Quechua, southern spelling". Each is a project of its own.
- accept both in one dictionary. That is friendly to everybody, but it will not help anybody to write evenly.
- begin with the one your school or newspaper uses, and say so.

**If there is none**, the dictionary is not the place to begin. Bring people together first: old and young, from
different villages, those who write and those who only speak. Making the word list can help with that. The words that
Spellseed asks about are often exactly the ones people write in different ways.

Write down what you decided, and why. A page is enough:

- Which letters do we use, and which accents? Are accents always written?
- Where does one word end and the next begin?
- Which apostrophe, which hyphen?
- What do we do with words from other languages, and with names?
- Which dialects are in it?

Keep the page beside the project. In five years somebody will ask.

And remember what the red line does to people. "Not in the list" does not mean "wrong". Say so when you give the
dictionary out, above all to children.

## Make the dictionary

Choose **Start with my language**, type its name, and create the project. If it is not found, use the name as you typed
it. At the top are six places. Go through them in any order, and as often as you like. Every step can be undone, in the
**Menu**.

### Texts

![The place "Texts": buttons to add files or paste text, the number of words so far, and a list of texts with author, licence and permission.](images/texts.webp)

Put in your texts. For each one, choose **Edit details** and note the title, who wrote it, and who allowed you to use
it. Do it at once. After a year nobody remembers.

Spellseed says when something looks odd: a page header that comes again and again, or a passage in another language. You
decide whether to leave it out.

If people who know the language have already checked a list of words, put it in with **Use a list of words**. All its
words are then accepted without a question.

On a wide screen, a page from your own texts stands beside it. The red lines show what the dictionary does not know yet. Watch them
disappear.

### Letters

![The place "Letters": the letters c and x occur in only one word each, with the words, and the question whether they belong to the language.](images/letters.webp)

Here you see every letter in your texts, the rare ones first. This is where you find a letter typed on a foreign
keyboard, or a sign from another alphabet that only looks the same. For each one, say that it belongs to your language,
or what it was meant to be.

Further down you choose what may stand inside a word: apostrophe, hyphen, other signs. If you do this **before** you
answer many words, you will not have to do anything twice.

### Words

![The place "Words": is "doant" written the way you would write it? Buttons for yes, no, later, and "It should be donat". Below are the reasons for the question.](images/words.webp)

Words that occur three times or more, and have nothing odd about them, are accepted without asking. You see the others
one at a time, the most useful first, with the reason for the question.

- **Yes**: people write it this way. It belongs into the dictionary.
- **No**: it does not belong there.
- **It should be …**: it is a slip, and this is the right word. The dictionary will suggest it later.
- **Later**: you are not sure. Ask somebody.

**You do not have to finish.** The most useful questions come first, and you can stop at any time.

**Look through the accepted words, too.** Click **Show these … words**. Nobody has checked them. If a mistake is common
in your texts, it has got in, and only you can see that. In
[our tests](../bench/RESULTS.md#2-how-many-mistakes-get-into-the-dictionary) most of the mistakes that were made again
and again got in this way.

**Were your texts written with care?** Then you can accept words seen twice as well. In
[our tests](../bench/RESULTS.md#7-are-the-settings-of-the-automatic-rule-good) the dictionary knew about 4 or 5 more of
100 words after that, with no more slips on average, but a mistake that somebody makes by habit gets in more easily.
Leave it at three if the texts were read from paper by a machine, or if you have more than 100,000 words of text.

### Endings

![The place "Endings": the word "tala" with its forms talano, talaka, talan and talashi, and below it other words with the same endings.](images/endings.webp)

In many languages one word has many forms, like *house, houses*. Write one word and the forms it takes. Spellseed then
shows other words that seem to behave the same way. Forms on a dark ground are in your texts. Those with a dashed
outline are guesses. Tap the ones that do not exist.

Take a word you know well, and only forms that people really use. If words of another kind take other endings, teach one
of those as well.

Do not expect too much here. In [our tests](../bench/RESULTS.md#4-what-does-teaching-endings-add) endings added little
on a single text, and in some languages the same number of answers about single words brought more. They help most with
forms that are in none of your texts. If your language does not work with endings, leave this place out.

### Try it

![The place "Try it": still a draft, 69 of 100 words. A drawn page shows how many words would be underlined.](images/try.webp)

Write something, a message or a few lines about your day, and see what is underlined. That tells you more than any
number.

Below it is the report. The large number says how many of 100 words the dictionary would know in a new text like yours.
Under 90 it is a draft. That is not a bad mark for you or for your language. It means that there is not enough text yet,
or that many words still wait for an answer. The report also says which of the two helps more.

The number is an estimate, and it can be too friendly. In one of our tests it said 85.7, and the truth was 75.2. It is
more honest when you have at least five texts of some length, by different people.

### Take it home

![The place "Take it home": blocks for LibreOffice, for Firefox and Thunderbird, and a page for everybody else, each with a button.](images/home.webp)

Fill in the title page and choose what you need. More about this under [Pass it on](#pass-it-on).

### Save it as a file

The app keeps your work in the browser. **That is not safe enough.** Browsers sometimes clear their storage, and
computers break. After every session, open the **Menu** and choose **Save as a file**. You get one file that ends in
`.spellseed`. Copy it to a USB stick, or send it to somebody you trust. With **Open a saved project** on the first page
you go on from there.

Texts that you keep out of shared files are not in it. Keep those yourself.

## Work as a group

A dictionary made by one person shows how one person writes. Three or four people are better, and more fun.

**Together in one room.** One computer, a large screen, everybody looks at the same word. One person presses the keys.
This is the best way to begin, because you find out where you disagree.

**Each at home.** One person looks after the project.

1. That person saves the project as a file and sends it to everybody. If texts must stay private, save it under **Take
   it home** with **Save the project without texts**. The others then see no sentences with the words.
2. Everybody opens it, and first of all clicks **Add your name** under **Words**. Then others can see later who answered
   what. Whoever does not want that works without a name.
3. Share out the work, otherwise everybody answers the same questions. For example, one person answers the words **One
   by one**, and another goes through **All words** in the order **By the alphabet**, from the end. A third teaches
   endings.
4. Everybody saves and sends the file back. The person who looks after the project opens the **Menu** and chooses
   **Merge a colleague’s copy**, one after the other.
5. The merged project goes out to everybody again for the next round. Do not go on with old copies.

**When two people disagree**, nobody is overruled. The word stays open, and Spellseed shows both answers under **Settle
differences**. Talk about it before you click. Those are the best conversations of the whole project. If you cannot
agree, accept both ways of writing. Both are your language.

**With a school class.** Pupils can bring words from their grandparents, look for the red lines in their own texts, or
explain why a word is right. Do not use texts by pupils without asking them and their parents.

**With git.** Teams that know it can keep a project as a folder and work on it together. That is described
[for the command line](CLI.md#work-in-a-team-with-git).

## Pass it on

You can give out a draft. Every file then says that it is one. Drafts are good for finding out what is missing. For
people who only want to write, wait until the report says **Good enough to use**.

Everything here is under **Take it home**.

### LibreOffice

LibreOffice is a free office program for Windows, Mac and Linux. Choose **Download for LibreOffice**. Then everybody who
should have the dictionary does this:

1. In LibreOffice, open Tools > Extensions, choose Add, and pick this file.
2. Close LibreOffice completely and start it again.
3. Open a text and select it with Ctrl+A.
4. Open Format > Character, look for the language, and choose it.
5. Switch on Tools > Automatic Spell Checking.

Step 4 is the one people forget. Without it, LibreOffice does not know which language the text is in. The app shows
these steps with the name of your language, and says where to look for it in the menu. They were tried with LibreOffice
24.2 on Linux. In other versions a menu may have another name.

### Firefox and Thunderbird

Firefox only takes add-ons that Mozilla, its maker, has signed. This costs nothing, but one of you has to do it:

1. Under **Id of the add-on**, choose an id of your own before the first time. It looks like a mail address, for example
   `spelling@our-school.example`. Never change it again, because updates find the add-on by it.
2. Choose **Download the add-on**.
3. Go to [Mozilla's page for add-ons](https://addons.mozilla.org/developers/), make an account, and upload the file. You
   can say that you will give it out yourself.
4. Mozilla gives you back a signed file. That is the one for everybody. They open it with Firefox and choose Add.
5. In a text box, click with the right mouse button, switch on Check Spelling, and choose the language under Languages.

**We have not gone this way to the end ourselves.** Please [tell us](../../../issues) if something is different.
Thunderbird does not ask for a signature, but we have not tried it there either.

### People who have neither

**Download the page** gives you one file with the whole dictionary in it. It opens in a browser, and you can write in it
or paste text. It also works without the internet. Send it by mail, or take it along on a USB stick. On an iPhone or
iPad it may only work when it is put on a website.

### Other programs

**Download the Hunspell files** is for programs that use Hunspell, and there are many. The app says where the files go
on a Mac and on Linux. We have not tried the Mac. Microsoft Word cannot use these files.

**Download for Keyman** gives a list of words for people who make keyboards with [Keyman](https://keyman.com), so that a
phone can suggest words while you type.

### Tell people

- Say that it is there, and show it: ten minutes at a meeting do more than a message.
- Say what it can do and what it cannot, and which spelling it follows.
- Say where to send missing words. Without an address nobody writes. It can go under **Contact** on the title page.
  Everybody can see it there, so take one that may be public.

## Keep it alive

Languages change, and people find words that are missing. Many dictionaries were made with much love and forgotten after
three years. This helps:

**Two people at least** know how it works and have the newest project file. Write their names down. If one moves away,
look for another.

**The project in three places**: on a computer, on a USB stick at the school, with somebody in another house. The
finished dictionary is not enough. The project holds your answers and the endings, and only from it can you go on
easily. Keep private texts apart, and just as safely.

**One day a year.** Choose a date that you will not forget, perhaps the day of your language. On that day:

1. Open the newest project file.
2. Put in what people have sent, and some new texts from this year.
3. Answer the first fifty questions.
4. Look at the report.
5. Raise the number under **Version**, for example from 1.0.0 to 1.1.0. Otherwise the programs do not notice the update.
6. Give out the new files, save the project, and copy it to the three places.

**When nobody can do it any more**, pass the project on: to a school, a library, an archive, a university, or everybody.
Do this while you still can. Settle first which texts may go along.

**If Spellseed itself disappears**, your work stays. The app that you have goes on working. A `.spellseed` file is an
ordinary zip file with text files inside, and [its format is described](../spec/project-format.md) so that others can
write programs for it. The finished dictionary is in the Hunspell format, which many programs read.

## Questions

**My language is not in the list.** Use its name as you typed it. If you know its ISO 639 code, three letters such as
`quz`, put it in as the language code.

**Two dialects write a word differently.** Say yes to both, or make two projects. See
[Agree on a spelling](#agree-on-a-spelling).

**We borrow many words from another language.** Then they belong to yours, if people use them that way. Accept them in
the spelling you want to see.

**Names?** Names of places near you are useful. Think twice about names of people.

**The dictionary underlines a word that is right.** Under **Try it**, click on it and add it. Then give out a new
version.

**It lets a mistake pass.** Under **Words**, search for it and keep it out. If it is not in the list, an ending made it:
look at the word under **Endings**. Sometimes a slip is also another word that exists. No spell checker of this kind can
notice that.

**I closed the browser. Is everything gone?** No. Open the app in the same browser. Your projects are on the first page.

**I have a new computer.** Open the `.spellseed` file there.

**Can it correct grammar or translate?** No. It looks at one word at a time.

**What does it cost?** Nothing.

**Something is broken, or I do not understand it.** Tell us in an [issue](../../../issues), in any language. If you had
this question, others have it too.
