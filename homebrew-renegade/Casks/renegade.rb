# Homebrew Cask for Renegade — https://github.com/sigmoidal/renegade
#
# This file is the staged contents of a TAP repo. Homebrew requires the tap
# repo to be named "homebrew-<something>" (the prefix is not optional), e.g.
#   github.com/sigmoidal/homebrew-renegade  →  tap "sigmoidal/renegade"
# and casks must live in a top-level Casks/ directory, i.e. Casks/renegade.rb.
#
# ── TODO before the first release ────────────────────────────────────────────
#   1. Replace "sigmoidal" everywhere below with your real GitHub org/user.
#   2. Bump `version` to match apps/desktop/package.json.
#   3. Cut a GitHub Release tagged v<version> with BOTH dmgs attached:
#        Renegade-<version>-arm64.dmg   Renegade-<version>-x64.dmg
#      (produced by `pnpm --filter @renegade/desktop package`).
#   4. Fill in the two sha256 values:
#        shasum -a 256 dist/Renegade-<version>-arm64.dmg dist/Renegade-<version>-x64.dmg
#   5. For a CLEAN `brew install` (no Gatekeeper prompt) the dmgs must be
#      Developer ID signed + notarized. Unsigned dmgs install but require a
#      one-time right-click → Open, and CANNOT go in the official homebrew/cask
#      tap (Gatekeeper-failing casks are being disabled there on 2026-09-01).
# ─────────────────────────────────────────────────────────────────────────────

cask "renegade" do
  arch arm: "arm64", intel: "x64"

  version "0.1.0"
  # placeholders — fill in via `shasum -a 256 …`; the two arches must differ.
  sha256 arm:   "0000000000000000000000000000000000000000000000000000000000000000",
         intel: "1111111111111111111111111111111111111111111111111111111111111111"

  url "https://github.com/sigmoidal/renegade/releases/download/v#{version}/Renegade-#{version}-#{arch}.dmg",
      verified: "github.com/sigmoidal/renegade/"
  name "Renegade"
  desc "Local-first AI chat with open-source models, no kill-switch"
  homepage "https://github.com/sigmoidal/renegade"

  livecheck do
    url :url
    strategy :github_latest
  end

  # Uncomment once electron-updater is wired (the build already ships the .zip
  # that Squirrel.Mac needs). This asserts the app updates itself, so
  # `brew upgrade` won't fight the in-app updater. Until then, leave it off.
  # auto_updates true

  # Minimum supported macOS — a bare symbol means "this version or newer".
  # Matches the bundled Ollama's floor; adjust if needed.
  depends_on macos: :sonoma

  app "Renegade.app"

  # NOTE: `zap` only runs on `brew uninstall --zap`. It deliberately does NOT
  # touch ~/Library/Application Support/Renegade/vault (your conversations) or
  # .../models (multi-GB downloaded weights) — those are user data and must
  # survive an uninstall. It clears only the re-downloadable Ollama binary plus
  # caches, prefs, saved state and logs.
  zap trash: [
    "~/Library/Application Support/Renegade/ollama",
    "~/Library/Caches/com.renegade.app",
    "~/Library/Logs/Renegade",
    "~/Library/Preferences/com.renegade.app.plist",
    "~/Library/Saved Application State/com.renegade.app.savedState",
  ]
end
