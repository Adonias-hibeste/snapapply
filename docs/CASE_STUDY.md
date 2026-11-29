# Case study: SnapApply

**A Telegram assistant that turns a screenshot of a job post into a checked, ready-to-send
application, without inventing anything.**

## The problem

Writing a specific message for every job is slow. General chat assistants are fast, but
they add experience you do not have, sound like a template, and miss details such as a
code word that must open the proposal.

## What was built

1. Send screenshots or text to a private Telegram bot.
2. It replies with what it understood: role, company, contact, channel, codes and
   screening questions. Anything unreadable or missing is asked, not guessed.
3. It writes a draft in the format of the channel, with a checklist of what to attach.
4. Buttons and plain-language requests refine it. The user sends it.
5. Applications are logged, and a reminder asks about follow-ups.

## The interesting problems

### Trusting a model with someone's reputation

A confident false sentence in an application is worse than no application. The draft
passes three layers before it is shown:

- **Structure.** The model may only use facts from the profile and must cite which fact
  supports each claim. Unconfirmed lines never reach the prompt.
- **Code.** Required codes, answers, length, links, money amounts and numbers are checked
  by ordinary functions with unit tests.
- **Review.** A second model call looks for claims the facts do not support.

The code layer exists because the review alone was not enough: in testing a draft quoted a
monthly rate nobody had given, and the review passed it.

### Speed against accuracy

Turning model reasoning off made reading posts about four times faster and seven times
cheaper, for about one point of accuracy. The review step went the other way: on the same
planted false claims it caught 22 of 22 with reasoning on and 19 of 22 with it off, and
after the instructions were tightened both caught 22, but reasoning off raised four false
alarms on true statements against one. So the setting is chosen per step, from measurements.

### Values a vision model reads confidently and wrongly

Every model compared confused `0/O` and `1/l` in a code. Confidence scores did not show
it, so emails and codes with lookalike characters are always confirmed with the user.

### Privacy

The bot answers one Telegram account and silently ignores everyone else. Model requests go
only to hosts with zero data retention. Logs redact message bodies and personal fields.
The profile, CV and keys are never committed.

## Results

On 16 fictional posts (see [EVALS.md](EVALS.md) for method and limits):

- 114 of 116 extracted fields correct.
- Required codes and screening answers present in 12 of 12 drafts.
- 10 of 12 drafts had no unsupported claim left; the other 2 were shown with a warning.
- About one cent of model cost per drafted job.

## Stack

TypeScript (strict), Node 24, grammY, OpenRouter, Zod, Supabase (Postgres and private
storage), pino, Vitest, GitHub Actions, Render.

## What is next

- Fewer rewrites per draft, to bring the typical wait down from about 27 seconds.
- Evaluation on real screenshots.
- Gmail drafts with the CV attached.
