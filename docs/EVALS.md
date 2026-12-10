# Evaluation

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

Two posts (`low-pay-store`, `unrealistic-clone`) expect Maybe or Skip although the rules take
only 10 off per red flag, so a strong match with a flag still scores Apply. A live run will show
whether the flag penalty should be larger.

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
