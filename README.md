# Lector

Listen to an article while following each word on the page. Five English voices run on your computer, even offline. No account or API key needed.

**[Download Lector for Chrome or Dia](https://github.com/dena-sohrabi/lector/releases/latest/download/Lector.zip)** · [Install](#install) · [Privacy](PRIVACY.md) · [Source and licenses](SOURCES.md)

![An essay with a mint sentence highlight, a darker current word and the matching Lector player](docs/reader.png)

## Install

1. Download **[Lector.zip](https://github.com/dena-sohrabi/lector/releases/latest/download/Lector.zip)** and unzip it. Keep the **Lector** folder somewhere permanent.
2. Open **Manage Extensions** in Dia or visit `chrome://extensions` in Chrome.
3. Enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`.
4. Refresh an article you already have open. Try [Putting Ideas into Words](https://www.paulgraham.com/words.html).

This is a manual installation. To update, replace the contents of the same folder and click **Reload** in Manage Extensions. Keeping the same folder preserves the local extension ID and bookmarks. If you cloned this repository, load the **extension** directory directly.

## Listen

Click **Listen** in the bottom corner. Lector prepares a few sentences, then highlights the current word and sentence as you listen. Click a word to continue from there, drag the slider or skip by sentence. Links and text selection still work.

- **Close a tab and come back.** Click **Resume** to return to the last highlighted word. Finishing the article clears its bookmark. **Start over** resets your place.
- **Make it yours.** Choose Heart, Bella, Michael, Emma or George. Adjust the speed from 0.75× to 2× and pick a highlight preset or your own colors. The controls match your choice.
- **Scroll independently.** Manual scrolling temporarily suspends auto-follow. Turn off **Follow as I listen** to keep it off. Lector respects reduced-motion settings.
- **Pause and continue.** Lector prepares roughly a minute of audio ahead while reading and up to two minutes while paused. When you return, Lector tries to play the saved clip immediately and prepare more in the background. Turn off **Save audio for faster resume** to clear the local audio cache.

![Lector with the player collapsed to its reading controls](docs/listen.png)

## What works best

Lector works best on English essays and articles in ordinary HTML. The toolbar icon can open the reader on a page that automatic detection missed. Browser pages, the built-in PDF viewer and image-only text are unsupported. Complex layouts, changing articles and unusual pronunciations may affect detection or word timing. The initial download includes the speech model. Speech generation speed depends on your computer.

## Develop

The extension uses Manifest V3 and plain JavaScript. No build step is required. The content scripts find the article, track word ranges and draw the highlights. A service worker coordinates one active narrator. An offscreen document queues audio from a local Kokoro worker and sends timing events back to the page.

Run `python3 scripts/package.py` to build the ZIP. With Node.js installed, run `npm install --no-save --package-lock=false playwright`, `npx playwright install chromium` and `node tests/scroll.cjs` to check scrolling on an article and in a nested pane. Run `node tests/punctuation.cjs` to check punctuation, inline formatting and click targets. See [the source notes](SOURCES.md) for model preparation and third-party build instructions.

## License

Lector is free software under the [GNU General Public License, version 3](LICENSE). Third-party libraries, voice data and model weights retain their [respective licenses](SOURCES.md).
