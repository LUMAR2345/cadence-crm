# AI log

**Tool used:** Claude (Anthropic), through the Claude app.

I used AI heavily, and I am declaring it fully. Claude wrote almost all of the code and the first drafts of the documents: the synthetic data generator, the normalisation functions and their tests, the SQL schema and views, the identity-resolution script, the screens, and the README, data model and activation plan. I also asked it to choose the business (it proposed Cadence Bike Works). My part was to set up and run everything on my own machine and accounts (Node.js, Git, GitHub, Supabase, Vercel), to load the data, to check that the numbers were right, to deploy the site, and to understand the result well enough to explain it.

## What I asked for and got straight away
- A complete CRM shaped like the padel-club model in the brief: three raw source tables, one contact table with its own id, a link table, interactions, consent and segments.
- Synthetic data with defects injected on purpose, plus an answer key saying which invented person each row really belongs to.
- Normalisation functions that return null instead of guessing, with unit tests (all 11 passed).

## What it got confidently wrong, and how it was caught
**The defect list was not true.** The generator's answer key said that all 3 "household" pairs (two different people sharing one family mobile) would be merged by pass 3, flagged, and could be undone. Comparing the CRM with the answer key showed 3 contacts mixing two people, but pass 3 had flagged only 2 of them. In the third case, one family member had left the email blank (a different injected defect), so the row carried only the shared phone, and pass 2 ("no email, same phone") attached it to the wrong person automatically, without a flag. Two defects that were designed separately combined into a case the rule handles badly. It is kept as a documented weakness: a shared phone is only medium evidence, so pass 2 should probably be flagged as well.

A smaller case of the same kind: the defect list said 10 web orders had a blank email, but the quality panel showed 11. The extra one was an exact-duplicate line copied from a blank-email order. The defects had been counted separately and assumed not to overlap.

**Installing the tools:** I was told to install Node.js and downloaded the newest version (v26). It installed "successfully" but crashed on the first command (`dyld: Symbol not found ... libc++`), because v26 needs a newer macOS than my laptop has. I fixed it by installing v22 LTS. "Latest" is not always the right choice.

## What I did or fixed by hand
- Installed and configured Node.js v22, Git and the command-line tools on my Mac.
- Created the GitHub repository and pushed the code. GitHub does not accept your normal password from the terminal, so I had to create a personal access token.
- Created the Supabase project and chose the **Transaction pooler** connection string (port 6543) instead of the direct connection, which my network cannot use.
- Loaded the data and **checked the numbers myself**: on my own Supabase database the resolution gave exactly the same counts as in the documentation (400 records matched on email, 326 on phone, 15 exact duplicates, 24 with no identifier, 540 people from 1,295 records).
- Deployed on Vercel, added the `DATABASE_URL` variable, and tested the live site on my phone in a private window.

## One thing I understand now that I didn't before
A customer's email cannot be their ID. People change it, share it and have several, and our workshop does not even collect it. So the CRM gives each person its own number, and every decision that two records are the same person is written down in the link table. That is what lets you answer "why do you think these are the same person?" and undo a wrong merge.