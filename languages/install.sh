#!/bin/sh
# Install only the language helper. Keep the unpacked extension in its permanent location.
set -eu
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
support="$HOME/Library/Application Support"
extension=${1:-"$support/Lector/Chromium/Lector"}
hosts=${2:-"$support/Radian/RadianKit/NativeMessagingHosts"}
home="$support/Lector/Languages"
test -f "$extension/translation.js" || { echo "Pass the folder containing the Lector 1.6 extension." >&2; exit 1; }
command -v uv >/dev/null || { echo "Install uv first (https://docs.astral.sh/uv/)." >&2; exit 1; }
if [ ! -x /opt/homebrew/bin/llama-server ] && [ ! -x /usr/local/bin/llama-server ]; then
  echo "Install llama.cpp with Homebrew for Persian prose translation." >&2
  exit 1
fi
if [ ! -x "$home/venv/bin/python" ]; then
  uv venv --python 3.12 "$home/venv"
fi
python="$home/venv/bin/python"
uv pip install --python "$python" -r "$source_dir/requirements.txt"
"$python" "$source_dir/download.py" "$home"
"$python" "$source_dir/register.py" "$home" "$hosts" "$extension"
