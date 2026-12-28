# Contributing to Neko

You can improve keyboard navigation, VoiceOver labels, the home screen, filters or Mika's answers. Download the source or clone the repository and create a branch for your change.

## Before submitting

- Describe the expected behavior, what happened and how to reproduce it. Include the platform, OS version and Neko version.
- Use test profiles. Remove real names, history, invitation codes, network addresses, cookies, keys and personal links from screenshots and logs.
- Keep the attribution notices for data and models. Document the origin and license of any assets you add.
- Keep episode files and protected data out of the repository. You can test playback fixes with a local clip you own.

## Tests

Run `node --test Tests/*.test.cjs Tools/editorial.test.mjs` with Node 22 or later. Use `Tests/StoryRecovery.command` for local plot retrieval. The scripts `Tests/DuoLocal/run.sh`, `Tests/DuoLink/run.sh` and `Tests/DuoRoom/run.sh` exercise rooms in a test environment.

For button effects, run `node Tests/Library/ActionHover.cjs` with the same Playwright setup as the [website tests](Web-guide.md). It compares pixels during hover and checks keyboard focus, touch and reduced motion.

On Mac, run `./build.command`. For iPhone, open `Neko.xcodeproj`, select a test simulator and press ⌘U. For website changes, check the menu, downloads, keyboard navigation and reduced motion on both wide and narrow screens.

If the remote repository is available, open a pull request with your results. You can also generate a patch with `git format-patch -1`. Report potential vulnerabilities privately to the project maintainer.
