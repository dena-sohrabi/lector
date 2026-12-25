# Lector 1.6.6

For the English reader, unzip **Lector.zip**. In your Chromium browser, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the **Lector** folder. Refresh open articles. To update, replace the files in the same folder and reload Lector.

## Optional translation in Radian on Apple silicon

Translation buttons are hidden by default. Open the player, click the sliders icon for **Reading settings**, and turn on **Show translation button**. Turn it off again to hide both icons and close the translation pane. Saved translations stay on your device.

Click the language icon next to **Listen** on an English article. Choose Persian, Arabic, Spanish, French or German. The translation opens above the player, with the current passage first. The pane opens at full height. Click the translation icon again to fold it away. Pulsing dots at the end of the text mean more passages are on the way. The bottom player always reads the original English. The English highlight follows each spoken word while the translation highlights the corresponding sentence. Click a translated word to play from its approximate English equivalent. Closing the upper pane keeps the audio controls available.

The reader matches words and phrases between languages locally. Common English phrasal verbs such as “go on” stay together. Word positions and remaining time are approximate because the languages can differ in length and word order. Check idioms, names and important details against the English original. Persian uses Qwen with nearby text for context. The smaller NLLB translator handles other languages and acts as a fallback for Persian if the larger model is unavailable. NLLB is intended for noncommercial research use. See SOURCES.md in the extension for model details.

## Saved translations

**Save translations** is on by default. Choose the same language when you return to an article to reuse saved passages. Lector translates missing or edited passages and may refresh neighboring Persian sentences for context. Up to 12,000 passages are stored locally in this browser profile. Turn off **Save translations** in reading settings to clear them and stop saving. Private windows skip the cache.

## Floating menu

In Reading settings, enable **Floating menu**. Drag the six dots or the article title to move the reader. The handle also works beside Listen when the player is collapsed. Drag near a window edge to dock the player there. Lector remembers the position across articles and resizes. Translation opens on the side with room.

Double-click the handle to reset the position. With the handle focused, use the arrow keys to move, Shift for larger steps and Home to reset. Switch off Floating menu to return to automatic placement.

## Set up local translation

1. Keep the unpacked **Lector** folder somewhere permanent. The helper uses this path to identify your extension.
2. Install [uv](https://docs.astral.sh/uv/) and [llama.cpp](https://github.com/ggml-org/llama.cpp) with Unix socket support (`brew install llama.cpp`). Run the following from the folder containing the languages directory. Substitute the absolute path to the extension folder containing manifest.json.

       sh languages/install.sh "/full/path/to/Lector"

   The installer downloads Python dependencies and verified model files once. Allow about 4.5 GB for the language helper plus the extension and setup cache. English playback works independently.
3. In Radian, open chrome://extensions and reload Lector. For a fresh install enable Developer mode, choose Load unpacked and select that same extension folder. Refresh open articles.

## Check the connection

If translation fails, compare the ID printed by the installer to the ID on the Lector card. Rerun setup from the permanent directory if assets are missing. The installer refuses to overwrite a registration for a different extension path.

The local process is started by Radian on demand. It uses standard input and output. The Persian model runs over a private Unix socket, with no network port. Its temporary process exits with the helper. Removing the browser extension leaves the helper files on disk. To remove those too, delete only the Lector/Languages folder and the Radian/RadianKit/NativeMessagingHosts/org.lector.languages.json file under ~/Library/Application Support.
