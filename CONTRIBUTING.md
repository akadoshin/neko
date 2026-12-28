# Contributing to Neko

Welcome! You can help by checking a translation, reproducing a playback problem, improving keyboard navigation or contributing code. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Report a problem or suggest a feature

Search [existing issues](https://github.com/akadoshin/neko/issues) first. If you have a new report, [choose a template](https://github.com/akadoshin/neko/issues/new/choose). Include the platform, OS and Neko version, what you expected and what happened. For a feature, describe the task you want to accomplish.

Issues and pull requests are public. Use test profiles and remove personal data, credentials, private links, room codes and viewing history from examples, screenshots and logs. [Report security problems privately](SECURITY.md).

## Make a change

1. [Fork Neko](https://github.com/akadoshin/neko/fork), clone your fork and create a branch from the latest `main`, for example `git switch -c fix-keyboard-focus`.
2. Keep the change focused. For a bug fix, add a regression test when possible. Check English and Spanish if you change user-facing text.
3. Run the relevant checks below. Keep source credits and document the origin and license of new assets in [THIRD_PARTY.md](THIRD_PARTY.md). Use a local clip you own for playback tests. Leave media files, private data and signing material out of Git.
4. Review `git diff --cached` before committing, then push your branch to your fork. Open a pull request against [akadoshin/neko](https://github.com/akadoshin/neko/pulls) on `main`. Explain the change, link any related issue and describe which tests you ran and which you could not run.

## Run the automated checks

From the repository root with Node.js 22.19 or later, npm and Python 3, run the same checks as the **Neko CI** job.

```sh
npm ci --ignore-scripts --prefix Deploy
npm ci --ignore-scripts --prefix Relay
bash Tools/ci.sh
```

These checks do not require deployment credentials or paid AI accounts. For a faster check while editing the app, run `node --test Tests/*.test.cjs Tools/editorial.test.mjs`.

## Check the affected platform

- **Mac** · Run `./build.command` on an Apple silicon Mac and open `dist/Neko.app`. Check keyboard controls and VoiceOver labels for UI changes.
- **iPhone** · Open `Neko.xcodeproj`, select the Neko scheme and a simulator, then press ⌘U. See the [iPhone test guide](iPhone/README.md#tests).
- **Local search** · Run `Tests/StoryRecovery.command` on a Mac for plot retrieval.
- **Watch Together** · Run `Tests/DuoLocal/run.sh`, `Tests/DuoLink/run.sh` and `Tests/DuoRoom/run.sh` on a Mac.
- **Website** · Follow the [website test guide](Web-guide.md#landing-page-interactions) and check narrow and wide layouts with a keyboard, touch and reduced motion. For library action buttons, run `node Tests/Library/ActionHover.cjs` with the same Playwright setup.

Read integration tests before running them. Some need a separate local server or contact third-party services.

## Review and merge

Every change to `main` goes through a pull request. The maintainer reviews external contributions before letting their workflows run. Keep your branch current, resolve review threads and wait for **Neko CI**. Only a maintainer can merge. GitHub combines a pull request into one commit. Publishing an app version is a [separate step](Updates.md).
