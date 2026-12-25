# Lector privacy policy

Lector reads articles aloud on your device. It does not collect or transmit your browsing history, page text, playback history, audio or preferences to the developer or any external service. No account, analytics, ads or remote speech API are used.

## Page access

The reader runs on HTTP and HTTPS pages to detect readable articles and show a small player. It reads visible page content to locate the article. By default, when it detects an article in a visible tab, it prepares up to four short passages locally, starting at your saved position if available. Before you press Play, these newly prepared clips stay in memory. Preparation alone does not save a bookmark, play audio or write audio to disk. Turn off **Prepare audio on open** in settings to disable this background work. It is disabled in private windows. Selected passages and upcoming text are passed between local extension components for speech and highlighting. The English speech model and voices are included with the extension. The sites you visit may have privacy practices of their own.

## Optional translation in Radian

Choosing a language sends the article title and text in batches to a helper on this Mac using the nativeMessaging permission. For Persian, the helper includes neighboring sentences for context and runs a separate local model over a private Unix socket. The same connection carries word boundaries to match clicks in the translated text to positions in the English article. All alignment runs locally. The helper is registered for the unpacked extension ID. It does not log the text, transmit it over the network or save translations. Its models and dependencies are downloaded during setup. Only the original English is narrated. Bookmarks still use the corresponding English position.

## Storage

With **Save translations** on (the default), the extension keeps up to 12,000 translated passages, including translated headings, in the browser profile’s local IndexedDB. They can contain private information. Each entry includes a timestamp, translation quality label and word positions for seeking. The lookup key is a hash of the page identifier, language and source passage with token boundaries and relevant context. The cache stores the translated text in readable form. It does not store the original URL or a separate copy of the English text. Oldest entries are evicted first. Private windows bypass the cache. Turn off **Save translations** to clear the saved passages and prevent further caching. The translation already displayed stays open until you close the reader.

The browser stores your voice, speed, follow setting, floating menu preference, relative player position and highlight colors in the extension's local storage. For an unfinished article, Lector stores a hash of the normalized page address, a passage fingerprint, word count and position. These identifiers allow Lector to recognize the article later. Bookmarks contain no raw article text, titles or plain page addresses. They are local to the browser profile and are not synced by Lector. Private windows do not read or write bookmarks.

Lector holds the upcoming audio queue in memory. By default, **Save audio for faster resume** also keeps up to 32 recent clips (24 MiB total) in the extension’s private local IndexedDB storage. Anyone who can access that storage may be able to hear the article content. Keys are hashes of the article address and voice/passage combination. Clips more than 24 hours old are ignored and pruned on subsequent writes. Private windows do not use this disk cache.

Turn off **Save audio for faster resume** in the player settings to clear the cache and prevent further disk caching. Your reading position will still be saved. Lector uses a local extension background or offscreen page for local speech synthesis, buffering and playback.

## Your choices

Use **Start over** to clear the current position. Continuing to read creates a new position. Finishing an article clears its bookmark. Remove the extension to clear its stored settings and bookmarks. You can also limit site access in your browser's extension settings.

For questions, use the [project issue tracker](https://github.com/dena-sohrabi/lector/issues). Issues are public, so please leave out personal information and private article links.
