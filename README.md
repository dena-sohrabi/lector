# Lector

Listen to an article while following each word on the page. Once the page is open, five English voices can read it offline. No account or API key needed.

**[Download for Chromium browsers](https://github.com/dena-sohrabi/lector/releases/latest/download/Lector.zip)** · [Install](#install) · [Privacy](PRIVACY.md) · [Source and licenses](SOURCES.md)

![An essay with a mint sentence highlight, a darker current word and the matching Lector player](docs/reader.png)

## Translate an English article

Translation buttons are hidden by default. Open the player, click the sliders icon for **Reading settings**, and turn on **Show translation button**. Turn it off again to hide both icons and close the translation pane. Saved translations stay on your device.

Click the language icon next to **Listen** or in the player header. Select Persian, Spanish, Arabic, French or German to start. Playback stays in English. The highlight follows the spoken word in English and the entire matching sentence in the translation. Click the translation icon to fold the panel away. Clicking a translated word jumps to its approximate English equivalent.

**Save translations** is on by default. Choose the same language when you return to an article to reuse saved passages. Lector translates missing or edited passages and may refresh neighboring Persian sentences for context. Up to 12,000 passages are stored locally in this browser profile. Turn off **Save translations** in reading settings to clear them and stop saving. Private windows skip the cache.

Translation requires the optional language helper for Radian on Apple silicon Macs. The ZIP includes the setup scripts. English playback works without the helper. The Firefox and Safari previews support English playback only.

See [language setup](languages/README.md) for the one-time installation. The setup downloads about 4.5 GB of model files and dependencies. Translation runs locally after setup. The NLLB model is intended for noncommercial research. See [model details](SOURCES.md).

## Install

### Chromium browsers

Use the main ZIP for Chrome, Radian and Dia. Other desktop Chromium browsers such as Edge, Brave, Arc, Opera and Vivaldi can use the same build if they allow unpacked extensions and provide the Chrome offscreen API. Individual browsers may vary.

1. Download **[Lector.zip](https://github.com/dena-sohrabi/lector/releases/latest/download/Lector.zip)** and unzip it. Keep the **Lector** folder somewhere permanent.
2. Open **Manage Extensions** in Dia or visit `chrome://extensions` in Chrome or Radian.
3. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
4. Refresh an article you already have open. Try [Putting Ideas into Words](https://www.paulgraham.com/words.html).

This is a manual installation. To update, replace the contents of the same folder and click **Reload** in Manage Extensions. Keeping the same folder preserves the local extension ID and bookmarks. If you cloned this repository, load the **extension** directory directly.

### Firefox preview

Download [Lector-Firefox.zip](https://github.com/dena-sohrabi/lector/releases/download/v1.5.0/Lector-Firefox.zip) in desktop Firefox 142 or newer. Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select the ZIP. Refresh open articles. This preview is unsigned. Firefox removes temporary installations on restart. [Mozilla’s signing guide](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/) explains permanent installation.

### Safari developer preview

The [Safari Xcode project](https://github.com/dena-sohrabi/lector/releases/download/v1.5.0/Lector-Safari-Xcode.zip) is for developers. Open the project in Xcode on a Mac, select the macOS scheme and configure signing for the app and its extension. Build and run the app, then enable Lector in Safari and allow access to the sites you want to read. The macOS target has been compiled. Playback in Safari and support for iOS and iPadOS are unverified. There is no App Store release.

## Listen

When you open an article in a visible tab, Lector quietly prepares the opening or the passage you last read. Click **Listen** or **Resume** in the bottom corner. If you click before the first clip is ready, playback starts as soon as it finishes. Click a word to continue from there, drag the slider or skip by sentence. Links and text selection still work.

- **Close a tab and come back.** Click **Resume** to return to the last highlighted word. Finishing the article clears its bookmark. **Start over** resets your place.
- **Control background work.** Turn off **Prepare audio on open** in settings to wait until you press Play. Opening clips stay in memory until you start listening.
- **Make it yours.** Choose Heart, Bella, Michael, Emma or George. Adjust the speed from 0.75× to 2× and pick a highlight preset or your own colors. The controls match your choice.
- **Keep reading line centered.** This optional setting follows each new line in the middle of the page or reading pane, as far as the scroll limits allow. It starts off.
- **Move the player.** Enable **Floating menu** in reading settings. Drag the title or the six-dot handle to place the player. Double-click the handle to return it to the bottom right.
- **Scroll independently.** Manual scrolling temporarily suspends auto-follow. Turn off **Follow as I listen** to keep it off. Lector respects reduced-motion settings.
- **Pause and continue.** Lector prepares roughly a minute of audio ahead while reading and up to two minutes while paused. When you return, Lector tries to play the saved clip immediately and prepare more in the background. Turn off **Save audio for faster resume** to clear the local audio cache.

![Lector with the player collapsed to its reading controls](docs/listen.png)

## What works best

Lector works best on English essays and articles in ordinary HTML. The toolbar icon can open the reader on a page that automatic detection missed. Browser pages, the built-in PDF viewer and image-only text are unsupported. Complex layouts, changing articles and unusual pronunciations may affect detection or word timing. The initial download includes the speech model. Speech generation speed depends on your computer.

## Develop

The extension uses Manifest V3 and plain JavaScript. No build step is required. The content scripts find the article, track word ranges and draw the highlights. On Chromium, a service worker coordinates narration and an offscreen document manages audio. Firefox and Safari use a background page with the same playback code. Speech runs in a local Kokoro worker.

Build Firefox with `python3 scripts/browsers.py firefox Lector-Firefox.zip`. For Safari on macOS, run `python3 scripts/browsers.py safari build/safari` and `xcrun safari-web-extension-packager "$PWD/build/safari" --project-location "$PWD/build/apple" --app-name Lector --bundle-identifier com.denasohrabi.lector --swift --copy-resources --no-open --no-prompt`. Use a unique bundle identifier for your own distribution.

Run `node tests/floating.cjs` for player placement, `node tests/bilingual.cjs` for synchronized highlighting and `node tests/translation-cache.cjs` for saved translations. With the Mac helper installed, run `node tests/translation.cjs` for end-to-end translation and playback.

Run `node tests/center.cjs` to check centering and saved preferences, and `node tests/resume.cjs` to check playback after a browser restart. To exercise the page code in other engines, install the matching Playwright binaries and pass `firefox` or `webkit` to the punctuation and scroll tests. These engine checks do not install a Safari extension.

Run `python3 scripts/package.py` to build the ZIP. With Node.js installed, run `npm install --no-save --package-lock=false playwright`, `npx playwright install chromium` and `node tests/scroll.cjs` to check scrolling on an article and in a nested pane. Run `node tests/punctuation.cjs` to check punctuation, inline formatting and click targets. Use `node tests/opening.cjs` to test silent preparation with the real local voice and `node tests/priority.cjs` for early clicks and narration across tabs. See [the source notes](SOURCES.md) for model preparation and third-party build instructions.

## License

Lector is free software under the [GNU General Public License, version 3](LICENSE). Third-party libraries, voice data and model weights retain their [respective licenses](SOURCES.md).
