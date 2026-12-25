# Security

## Report a problem in private

Please do not write about it in public first. Use **[Report a vulnerability](../../security/advisories/new)** on the
"Security" page of this repository. Only the people who look after Spellseed can read what you write there. You need a
GitHub account.

If the button is missing, open an [issue](../../issues) that says only that you have found a security problem and need a
private way to report it. Leave the details out.

Say what you did, what happened, and with which version and browser or system. A small file that shows it helps most.
Never send texts that belong to a community. An invented example will do.

## What happens then

Spellseed is looked after by volunteers, at the moment by one person. We promise no deadline. We do promise to answer
honestly, to tell you when it is repaired, and to name you in the notes if you want that. If you hear nothing for 90
days, it is fair to publish what you found.

Only the newest version is repaired.

## What we count as a security problem

Spellseed is meant to be safe for people whose texts are sensitive. So these count, even if no computer is harmed:

- The app or the program sends anything anywhere, apart from the app fetching its own files.
- A text marked "Keep this text out of shared files" ends up in a saved project or a dictionary.
- A file somebody opens, such as a text, a project or a dictionary, runs code, or writes outside the folder it should.
- A word or a title in a project runs code in the one-page checker made from it.
- `spellseed app` can be reached or steered from another computer or by another website.

This is known and intended, and the app says so: the single **words** of a text that is kept out, how often they occur,
and its title, author and permission are in the project file. Names of people can be among them.
A finished dictionary names the title, author and licence of every text, but not what was noted about the permission.

## Checking what you downloaded

`SHA256SUMS.txt` on the [releases page](../../releases) has a checksum for each program. On Linux, with both files in
one folder:

```
sha256sum --check --ignore-missing SHA256SUMS.txt
```

This shows that a download is complete and is the file named on that page. It does not prove who made it: the programs
are not signed.
