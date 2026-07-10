#!/usr/bin/env bash
# Install the roadmap skill by copying it into your Claude Code skills directory.
#
#   ./install.sh            # personal  → ~/.claude/skills/roadmap
#   ./install.sh --project  # project   → ./.claude/skills/roadmap
#
# The skill is zero-dependency; it only needs `node` on your PATH at runtime.
set -euo pipefail

src_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/roadmap"

if [[ "${1:-}" == "--project" ]]; then
  dest_dir=".claude/skills/roadmap"
else
  dest_dir="${HOME}/.claude/skills/roadmap"
fi

if [[ ! -f "${src_dir}/SKILL.md" ]]; then
  echo "error: ${src_dir}/SKILL.md not found — run this from the repo root." >&2
  exit 1
fi

mkdir -p "$(dirname "${dest_dir}")"
rm -rf "${dest_dir}"
cp -R "${src_dir}" "${dest_dir}"

echo "Installed the roadmap skill → ${dest_dir}"
if ! command -v node >/dev/null 2>&1; then
  echo "note: 'node' was not found on your PATH — install Node.js so the skill can render." >&2
fi
echo "Done. In Claude Code, try: /roadmap  (or just ask to 'create a roadmap')."
