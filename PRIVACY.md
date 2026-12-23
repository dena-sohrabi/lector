# Lector privacy policy

Lector reads articles aloud on your device. It does not collect or transmit your browsing history, page text, playback history, audio or preferences to the developer or any external service. No account, analytics, ads or remote speech API are used.

## Page access

The reader runs on HTTP and HTTPS pages to detect readable articles and show a small player. It reads visible page content to locate the article and generates narration only when you use the player. Selected passages and upcoming text are passed between local extension components for speech and highlighting. The speech model and voices are included with the extension. The sites you visit may have privacy practices of their own.

## Storage

The browser stores your voice, speed, follow setting and highlight colors in the extension's local storage. For an unfinished article, Lector stores a hash of the normalized page address, a passage fingerprint, word count and position. These identifiers allow Lector to recognize the article later. Bookmarks contain no raw article text, titles or plain page addresses. They are local to the browser profile and are not synced by Lector. Private windows do not read or write bookmarks.

Audio clips are temporary and held in memory. Closing the reader can discard them. Lector uses an offscreen extension page for local speech synthesis, buffering and playback.

## Your choices

Use **Start over** to clear the current position. Continuing to read creates a new position. Finishing an article clears its bookmark. Remove the extension to clear its stored settings and bookmarks. You can also limit site access in your browser's extension settings.

For questions, use the [project issue tracker](https://github.com/dena-sohrabi/lector/issues). Issues are public, so please leave out personal information and private article links.
