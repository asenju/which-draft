# Which Draft

[![Tests](https://github.com/asenju/which-draft/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/asenju/which-draft/actions/workflows/tests.yml)

Compare two pieces of writing without seeing who wrote them. Pick the one you would use, explain your choice, then reveal the names. Compare two models or give the same model different instructions.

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

## Try a comparison

- **Try eight examples** to judge saved responses to fictional sales scenarios. Choose a comparison, then select **Begin blind test**. You can read the same facts both writers received.
- **Paste your drafts** to compare your own work without an API key. Enter distinct labels and a shared prompt. You can set a maximum word count and check for exact phrases. Remove signatures that give the writer away.
- **Generate drafts** to try your own providers. Choose a provider for each side, enter your own API key, and select **List available models** or type a model ID. Each side can have separate writing instructions. Select **Generate and shuffle** to make two requests. Provider charges may apply.

## Read your results

Each round shuffles the two drafts independently. Pick A, B, Tie or Neither. You can also vote on instructions, factual support, clarity, tone and economy. Only your overall vote decides the winner. Word counts, repeated phrases and approximate sentence lengths are there to help you read.

The examples include archived model labels and AI judgments. The second comparison uses the same model with extra writing instructions on one side. One signature has been anonymized. The graders could favor their own writing, and their votes have no human calibration. Use the results to understand your preferences on these prompts.

## What stays local

The examples and pasted drafts work without a provider. Grading takes place in the tab. Reloading clears your session. **Download results** saves the prompts, drafts, labels, votes and notes as JSON, so treat that file as private.

The optional generator passes each key through the local server to the provider selected for that side. Listing models uses the key. Generating also sends the prompt and that side’s instructions. The app keeps keys in memory while the form is open and excludes them from downloads. It has no shared leaderboard, message delivery or hosted account system.

## Development

```sh
npm test
npm run build
npm start
```

Tests use simulated provider responses. The production server serves the compiled app on the same local port.
