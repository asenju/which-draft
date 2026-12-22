# Which Draft

[![Tests](https://github.com/asenju/which-draft/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/asenju/which-draft/actions/workflows/tests.yml)

Find out whose writing you like more, without seeing who wrote it. Play a quick game, then reveal the names, the ranking and how sure the result is. Compare up to four models, prompts or people.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/preview.png">
  <img src="docs/demo.gif" alt="Which Draft compares two library signs, records a vote for Draft A and reveals the authors.">
</picture>

## Run locally

Use Node.js 22.13 or newer and npm.

```sh
npm ci
npm run dev
```

Open [Which Draft](http://127.0.0.1:4317). The server listens on the local machine. Set `PORT` to use another port.

## Play a quick game

<img src="docs/game.png" alt="A round of Most and least. Three anonymous drafts sit side by side. Draft B is marked Most, Draft C is marked Least, and the Next comparison button is ready.">

Choose one of three games. The time estimates are for the eight saved tasks.

| Game | What you do | Best for |
| --- | --- | --- |
| **Most and least** | See every draft at once. Tap the one you like most, then the one you like least. About 11 minutes. | Ranking three or four writers with the least reading |
| **Duel** | See two drafts at a time. Tap the one you like more. About 21 minutes. | Close calls and sets with two writers |
| **Keep or cut** | See one draft at a time. Keep it or cut it. About 11 minutes. | Checking if any draft is good enough |

Pick, then select **Next comparison**. Until then you can change your mind, and **Back** returns to the last round. On a keyboard, use the arrow or number keys to pick, `T` for the same, `Enter` for next and `Z` to go back. You can stop and resume, because games save in your browser.

To judge your own writing, select **Load your own drafts** and choose a JSON file. **File format** on the same screen shows an example. You can also build a set with **Generate drafts**.

## How the game scores

- **One task, one result.** Each pair of writers gets one win, loss or tie per task. Extra votes on the same task never add evidence.
- **A clear winner needs proof.** An exact sign test decides if a lead is more than chance, with a Holm correction for the number of matchups. Smaller leads show an estimate of how many tasks would settle them.
- **Ranges on every score.** Each writer’s score has a 95% Wilson range based on the number of tasks.
- **Repeats test you.** Games with six or more rounds replay a few of them in a new order. The results show how often you made the same call. Repeats never count as votes.
- **Bias checks.** The results show how often you picked the first or the longer draft, how often you agreed with the AI graders, and which votes were too fast to have been read.
- **Identical drafts tie.** If two writers produced the same text, you see it once.

The eight saved tasks can only confirm a sweep. With three writers, the 20 sample briefs can confirm a 16 to 4 split.

## Other ways to compare

- **Detailed ballot** to judge saved responses to fictional sales scenarios. Choose a comparison, then select **Begin blind test**. You can read the same facts both writers received.
- **Paste your drafts** to compare your own work without an API key. Enter distinct labels and a shared prompt. You can set a maximum word count and check for exact phrases. Remove signatures that give the writer away.
- **Generate drafts** to try your own providers. Choose a provider for each side, enter your own API key, and select **List available models** or type a model ID. Each side can have separate writing instructions. Select **Generate and shuffle** to make two requests. Add briefs or setups to build a set for the quick game, with up to four writers. **Use the 20 sample briefs** adds the eight saved tasks and 12 more fictional sales situations. Every setup writes all 20, so three setups make 60 requests. If a request fails, generating again only requests the missing drafts. Provider charges may apply.

## Read a detailed ballot

Each round shuffles the two drafts independently. Pick A, B, Tie or Neither. You can also vote on instructions, factual support, clarity, tone and economy. Only your overall vote decides the winner. Word counts, repeated phrases and approximate sentence lengths are there to help you read.

The examples include archived model labels and AI judgments. The second comparison uses the same model with extra writing instructions on one side. One signature has been anonymized. The graders could favor their own writing, and their votes have no human calibration. Use the results to understand your preferences on these prompts.

## What stays local

The examples and pasted drafts work without a provider. Quick games and their draft sets save in your browser, and **Delete saved games** removes them. The other tabs keep nothing, so reloading clears them. **Download results** saves the prompts, drafts, labels, votes and notes as JSON, so treat that file as private.

The optional generator passes each key through the local server to the provider selected for that side. Listing models uses the key. Generating also sends the prompt and that side’s instructions. The app keeps keys in memory while the form is open. It leaves them out of downloads and saved sets. It has no shared leaderboard, message delivery or hosted account system.

## Development

```sh
npm test
npm run build
npm start
```

Tests use simulated provider responses. The production server serves the compiled app on the same local port.

`npm run build:page` writes the quick game to `dist-page/index.html`, a single file that needs no server. Add a draft set to play it first: `npm run build:page -- my-set.json`. Published as a Claude artifact with the `db` and `user` capabilities, it saves games to that artifact.
