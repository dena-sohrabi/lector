# Lector

## Translate an English article

Translation buttons are hidden by default. Open the player, click the sliders icon for **Reading settings**, and turn on **Show translation button**. Turn it off again to hide both icons and close the translation pane. Saved translations stay on your device.

Click the language icon next to **Listen** or in the player header. Select Persian, Spanish, Arabic, French or German to start. Playback stays in English. The highlight follows the spoken word in English and the entire matching sentence in the translation. Click the translation icon to fold the panel away. Clicking a translated word jumps to its approximate English equivalent.

**Save translations** is on by default. Choose the same language when you return to an article to reuse saved passages. Lector translates missing or edited passages and may refresh neighboring Persian sentences for context. Up to 12,000 passages are stored locally in this browser profile. Turn off **Save translations** in reading settings to clear them and stop saving. Private windows skip the cache.

Translation requires the optional language helper for Radian on Apple silicon Macs. The ZIP includes the setup scripts. English playback works without the helper. The Firefox and Safari previews support English playback only.

## Install in Chrome, Dia or another compatible desktop Chromium browser

1. Unzip the download and keep the Lector folder somewhere permanent.
2. Open `chrome://extensions` in the browser and turn on **Developer mode**.
3. Choose **Load unpacked** and select the **Lector** folder containing `manifest.json`.
4. Refresh any article tabs you already had open.

## Firefox and Safari previews

For Firefox 142 or later, select the Firefox ZIP using **Load Temporary Add-on** in `about:debugging#/runtime/this-firefox`. This preview lasts until Firefox restarts. Safari requires building and signing the Xcode project. See the [installation guide](https://github.com/dena-sohrabi/lector#install) for browser-specific downloads and testing limits.

## Listen

Open [How to Do Great Work](https://www.paulgraham.com/greatwork.html) and click **Listen** in the bottom right. The rounded highlights follow the sentence and current word. While the player is open, click any word to start reading from there, even when paused. Links open normally. Dragging to select text leaves playback alone. With normal following, scroll ahead and Lector gives you five seconds to find a passage before it follows the voice again.

- The center button pauses and resumes. The side buttons skip by sentence or phrase. Drag the slider to seek by word.
- Click the speed to cycle from 0.75× to 2×. The time remaining is an estimate based on word count.
- Turn on **Floating menu** in reading settings to drag the title or six-dot handle. Drag near an edge to dock there. Lector remembers the position across articles. Double-click the handle to reset it, or focus it and use the arrow keys to move and Home to reset. Turn the option off to restore automatic placement.
- **Keep reading line centered** is off by default. Turn it on in reading settings to keep the highlighted line near the middle of the visible page or reading pane. Manual scrolling briefly takes priority. At either end, Lector stops at the page boundary. Enabling centering also enables following. Turning off **Follow as I listen** turns off centering.
- Use the sliders button to choose your narrator, turn following off, or change highlight colors. Pick one of six presets or set separate colors for **Sentence** and **Current word**. **Reset** brings back lilac. The player matches your colors as you choose them. The tints blend with the page for readability.
- The × button stops playback and collapses the reader. It keeps your place on the page but releases prepared audio.
- The toolbar icon hides the reader or opens it manually if an article was missed.

## Returning to an article

Lector automatically saves the current highlighted word while listening, including when you skip or drag the slider. Close the tab whenever you like. On the same article in this browser profile, click **Resume** to continue. Only then will Lector follow the text and play the saved clip or prepare fresh audio if needed. Use **Start over** in reading settings to return to the beginning. Finishing the article clears its bookmark automatically.

Bookmarks match the page address, ignoring ordinary section links and common tracking parameters. Lector looks for the same passage if the text moves. If that passage has been rewritten or removed, playback starts at the beginning. Private windows do not save or retrieve bookmarks.

## Voices and playback

Heart is the default. Bella, Michael, Emma and George are also included. All five are English AI voices from Kokoro and run on your device. There is no separate download, account or API key. Word timing is estimated by the model and can vary around numbers and unusual words.

Lector starts preparing a short opening in the background when it finds an article in a visible tab. It uses your selected voice and saved position. While you are listening elsewhere, Lector gives the current narration priority. It waits for a click before playing, highlighting, scrolling or saving progress. You can turn off **Prepare audio on open** in reading settings. This feature is off in private windows.

If you press Play before the first clip is ready, Lector starts as soon as that clip finishes. It then generates about one minute ahead while you listen, and up to about two minutes ahead when you pause, with a limit of 40 upcoming passages. Prepared audio stays available during a pause even if the speech model goes idle. Switching voices, starting another article, leaving the page or closing the player can release that audio. Jumping beyond the prepared section, high speeds and a busy computer may require some additional preparation.

## Privacy and coverage

Lector runs on HTTP and HTTPS pages to find articles and display the button. A background document runs the speech model. Lector keeps a temporary queue in memory and saves your preferences locally. By default, it keeps up to 24 MiB of recent narration locally for quicker resume. Turn off **Save audio for faster resume** to clear that cache. For unfinished articles it keeps a local word position, word count and fingerprints of the page address and passage. It does not store raw URLs, titles or article text in bookmarks. It sends no text or audio to a server.

Best suited to ordinary HTML articles. Some feeds, embedded readers, complex web apps and pages with changing text may be missed or include extra text. It cannot read images, the browser's built-in PDF viewer or protected browser pages.
