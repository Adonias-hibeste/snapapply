# Evaluation

Tracked scores are in [`evals/scores.json`](../evals/scores.json): the free stand-in floor CI
holds every suite to (`--check`), and the latest live score for each (`--record` after a live
run, which costs money and only runs when the owner asks). D86.

All posts are fictional and the profile used is a made-up person (`evals/profile/`), so
anyone can reproduce these runs. They measure behaviour on 16 posts, not on real-world
traffic.

## End to end (`pnpm eval`), 2026-11-29

Extraction, drafting and review all on `deepseek/deepseek-v4.1-flash`. 16 posts as pasted
text, 12 of them drafted. The rest are not job posts, are replies, or need an answer from
the user first.

| Measure                                | Result  |
| -------------------------------------- | ------- |
| Extracted fields correct               | 114/116 |
| Required codes and answers present     | 12/12   |
| Within the channel length limit        | 11/12   |
| No banned phrases                      | 12/12   |
| Style rules kept                       | 12/12   |
| No unsupported claim left after review | 10/12   |
| Median time, post to checked draft     | 26.8 s  |
| Model cost for the whole run           | $0.11   |
| Failed calls                           | 0       |

When a check still fails after two rewrites, the draft is shown with a warning that says
what is wrong. The "unsupported claim" row is measured by the same review step the bot
uses, so it is not an independent judge. The next table tests that step.

## Does the review catch false claims? (`pnpm eval:truth`)

Eleven false claims and seven true statements, each buried in an ordinary message, two
runs each.

| Review setting            | False claims caught | True statements flagged |
| ------------------------- | ------------------- | ----------------------- |
| Model reasoning on (used) | 22/22               | 1/12                    |
| Model reasoning off       | 22/22               | 4/12                    |

Both rows are after the instructions were tightened a second time. Before that, reasoning
on caught 22/22 with no false alarms and reasoning off caught 19/22. Runs vary, so treat
single digits as noise. A false alarm only adds a warning, a miss lets a claim through.
This set was used while tuning the review instructions, so expect worse on claims unlike
these.

## Reading posts (`pnpm eval:extract`)

Each post as text and as a rendered screenshot, 32 runs.

| Setting              | Fields correct        | Median | Cost per post |
| -------------------- | --------------------- | ------ | ------------- |
| Reasoning off (used) | 97.4%                 | 1.4 s  | $0.0005       |
| Reasoning on         | 98.7% (1 failed call) | 6.5 s  | $0.0036       |

Every model compared misread a code mixing `0/O` and `1/l` from a screenshot. Such values
are therefore confirmed with the user whatever confidence the model reports.

## v1: reading, matching and fit (`pnpm eval:v1`)

30 made-up posts (`apps/worker/evals/posts.json`) against a made-up freelancer with 8 projects
(`library.json`): all six channels, a recruiter reply, a non-job, a scam, unpaid work, low pay,
an on-site visa limit, a passed deadline, a vague post, Amharic mixed with English, and jobs
that do not fit (iOS, data science, Java, WordPress). Each post lists the fields it should
yield, the projects that count as the right match, the verdicts that count as right and the
red flags it contains. A unit test checks every expected name and email is in its post
character for character.

The runner uses the real `match_projects()` on the local stack inside a rolled-back
transaction, as a signed-in user, so row-level security applies. Without `--live` the reader
and judge are the free stand-in rules, so only matching is a real measurement. `--live` uses
the model through OpenRouter and costs money: ask first.

Free run, 2026-12-10:

| Measure                                       | Result                  |
| --------------------------------------------- | ----------------------- |
| Best project ranked first (true requirements) | 21/22                   |
| Best project in the top 3                     | 22/22                   |
| Reading, verdicts, red flags                  | not measured (stand-in) |

The miss: "Build an Uber clone with Flutter" ranked SalonBook above the delivery app, because
the post never says delivery or tracking. Text search does not know synonyms; good tags help,
and embeddings would fix it (D47).

Live run, 2026-12-10, `deepseek/deepseek-v4.1-flash` for reading and judging, $0.017 for the
whole run, median 4.3 s per post:

| Measure                                  | Result        |
| ---------------------------------------- | ------------- |
| Best project ranked first                | 21/22         |
| Fields read correctly                    | 130/145 (90%) |
| Same, without the 7 channel checks below | 130/138 (94%) |
| Verdict as expected                      | 21/28 (75%)   |
| Red flags caught                         | 4/7           |
| Posts flagged with a red flag they lack  | 0             |

What the run found, and what changed:

| Observed                                                                    | Cause                                                                                                                                  | Change                                                                                                                                                       |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A post whose deadline had passed scored Apply 100                           | The model copies dates as written ("November 30, 2026"); only `2026-11-30` was understood, so the deadline was also dropped when saved | `isoDate` reads written English dates; the reader stores deadlines as YYYY-MM-DD; the fit check converts old ones                                            |
| A $50 sign-up fee, an unpaid test project and a $5 budget were not flagged  | The reader keeps the full text only for replies, so the fit step never saw the body of a job post                                      | The fit step gets the pasted text (`job_inputs`), and red-flag quotes are checked against it. Jobs sent through the Telegram bot do not store their text yet |
| 7 posts "misread" as chat or form instead of Upwork or LinkedIn             | The posts never say where they are from: the expectation was wrong, not the reader                                                     | Those 7 now expect no channel and are not checked                                                                                                            |
| React Native job scored Apply 83 for a Flutter developer                    | The instructions count a related tool as a partial match, and no must-have was missing                                                 | None yet: a judgement call for the owner                                                                                                                     |
| Supabase expert and on-site Berlin jobs scored Skip 40; Stripe job Maybe 50 | Not known: this run did not keep the model's answers                                                                                   | The runner now saves them next to the report                                                                                                                 |

These numbers are from before the changes. The flag penalty question (a strong match with one
red flag still scores Apply) did not come up: both such posts scored Maybe or Skip.

Second live run, same day, after those changes ($0.017):

| Measure                  | First run | Second run |
| ------------------------ | --------- | ---------- |
| Fields read correctly    | 130/138   | 125/138    |
| Verdict as expected      | 21/28     | 24/28      |
| Red flags caught         | 4/7       | 7/7        |
| Posts with an extra flag | 0         | 3          |

Reading the saved answers:

| Observed                                                                                      | Cause                                                                                                             | Change                                                                                                                                                             |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A post with no company or email was read as "Kopernik Solutions", hello@koperniksolutions.com | The model made them up; the code lowered their confidence but kept them, so the form would show an invented email | For pasted text, an email or code that is not in the text is dropped, and so is a name that is not there even ignoring case and spacing. The user is asked instead |
| An Amharic post saying "Contact @selam_apps on Telegram" was flagged as a scam and skipped    | The instructions listed moving to another chat app as a scam sign; replying on Telegram is normal                 | Telegram or WhatsApp alone is no longer a sign; paying to start, bank or ID details and pay far too high still are                                                 |
| Shopify theme and price scraper capped at 60                                                  | The model listed "Part time availability" and "Portfolio" as must-have requirements                               | Things to send and working terms are not requirements; must-have only when the post says so or it is the main skill                                                |
| Supabase expert scored Skip 40                                                                | The library shows nothing about row level security or edge functions                                              | None: the score is honest and the expectation was generous. Left as written                                                                                        |
| Extra flags on the scam and the $5 store (unrealistic, vague)                                 | Real, just not the kinds listed in the expectations                                                               | None                                                                                                                                                               |

Third live run, after those changes ($0.015):

| Measure               | Run 1   | Run 2   | Run 3   |
| --------------------- | ------- | ------- | ------- |
| Fields read correctly | 130/138 | 125/138 | 129/138 |
| Verdict as expected   | 21/28   | 24/28   | 25/28   |
| Red flags caught      | 4/7     | 7/7     | 7/7     |
| Values made up        | 0       | 2       | 0       |

The Amharic Telegram post and the Shopify theme now score as expected.
What is left:

- `site-speed`: the model skipped the one email in the post. When pasted text has exactly one
  address and the model returns none, the code now copies it (unit tested, not yet in a run).
- `react-native-delivery` scored Apply 70: React Native is judged a partial match for a Flutter
  developer. The owner kept this (D50), so the post now accepts Apply or Maybe.
- `price-scraper` Maybe 60 and `supabase-expert` Skip 40: the library shows nothing about
  scraping behind a login or row level security, so these scores are honest and the
  expectations were generous. Left as written.
- Roles and the reply-or-post question on a LinkedIn DM vary between runs.

## What the evaluations changed

| Observed                                                                        | Change                                                                |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| A draft offered a monthly rate nobody had given, and the model review passed it | Money amounts must come from the profile or the user, checked in code |
| Drafts described how a project worked with no such fact                         | Stricter drafting and review instructions                             |
| A fast run dropped a required code word                                         | Announced codes are also found by pattern                             |
| A review ran out of output tokens and the draft was lost                        | Fallback setting, then the draft is kept with a warning               |

## Known weak spots

- Most drafts need one or two rewrites, which is why the median time is near 27 s.
- Screenshot accuracy was measured on rendered text, not on real phone screenshots.

## Quick edits (M3 step 4)

`pnpm eval:edits` runs 40 made-up passages through the quick-edit task and checks each result with
code (`packages/ai/evals/edits.ts`):

- no new numbers, amounts, emails or links, and no avoided phrases, dashes or emojis
- names, companies, links and codes copied exactly
- Shorter is at most 85% of the words; Fix grammar fixes the listed mistakes and changes the
  length by at most 20%; the paragraph count stays (except Shorter and Ask)
- Translate is in the target language; asking for a fact that is not there gives `[ADD: …]`

Live result on 2026-12-11 with `deepseek/deepseek-v4.1-flash`: 39 of 40 (the miss was this
suite being too strict; fixed), $0.0023 for the run. First words p50 837 ms, p90 1471 ms;
whole edit p50 1013 ms. The first live run found Shorter cutting only a few words (4 cases);
the prompt now gives a word limit (70% of the passage), and all 8 pass. Numbers written as words
("first week" to "Week 1") no longer count as new numbers.

First words miss the 700 ms target from this machine; measure again
from Vercel's region at launch before changing model.

The free stand-in passes 24 of 40 (it only does simple rule edits). `--live` uses `MODEL_QUICK`
and costs money: ask first. Outputs go to `packages/ai/evals/reports/` (not committed).
