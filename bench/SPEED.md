# How long it takes

Written by `npm run bench`. These numbers depend on the computer and on what else it is doing, so they
change from run to run. All others are in [RESULTS.md](RESULTS.md).

Computer: Intel(R) Xeon(R) Processor @ 2.10GHz, 4 cores, 16 GB of memory,
Linux (linux), Node 22.24.0. The program uses one core.

From text files to a finished dictionary, 1,050,000 running words took 3.0 seconds.
Each number is from the middle one of 3 runs.

| Seconds                         | Made-up text in ten files | Estonian, the whole training part in one file |
| ------------------------------- | ------------------------: | --------------------------------------------: |
| Running words                   |                 1,050,000 |                                       281,938 |
| Different words                 |                   113,825 |                                        65,268 |
| Read the files                  |                       0.3 |                                          0.08 |
| Split them into words and count |                       1.4 |                                           0.5 |
| Look for odd words              |                       0.8 |                                           0.4 |
| Apply the automatic rule        |                      0.08 |                                          0.02 |
| Write the dictionary            |                       0.3 |                                          0.06 |
| Open it in the checker          |                      0.02 |                                          0.00 |
| **From files to dictionary**    |                   **3.0** |                                       **1.1** |
| Make the report card            |                       0.3 |                                           0.2 |

The made-up text has the word frequencies of a real language and ten endings. Its purpose is its size: no
text in this benchmark is that long.

The benchmark itself, without downloading, took 2 minutes with 3 languages at a time.
