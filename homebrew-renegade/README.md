# Renegade — Homebrew tap (staged)

This directory is the **staged contents of a Homebrew tap repo**. It is kept in
the monorepo so the cask is versioned alongside the app, but Homebrew can't read
it from here — you publish by pushing these files to a dedicated GitHub repo.

> **Replace `sigmoidal` with your real GitHub org/user** everywhere (here and in
> `Casks/renegade.rb`). The examples below assume the org is `sigmoidal`.

## Publish the tap (one-time)

1. Create a GitHub repo named **`homebrew-renegade`** (the `homebrew-` prefix is
   required — it's what lets `brew tap sigmoidal/renegade` resolve to
   `github.com/sigmoidal/homebrew-renegade`).
2. Push the contents of this directory to it, preserving the layout:
   ```
   homebrew-renegade/
     Casks/
       renegade.rb
     README.md
   ```
   (You can scaffold a fresh one instead with `brew tap-new sigmoidal/homebrew-renegade`
   and drop `Casks/renegade.rb` in.)

## Cut a release

```bash
# 1. build the signed, notarized dmgs (see apps/desktop/electron-builder.yml)
pnpm --filter @renegade/desktop package
#    → apps/desktop/dist/Renegade-<version>-arm64.dmg
#    → apps/desktop/dist/Renegade-<version>-x64.dmg

# 2. compute the checksums for Casks/renegade.rb
shasum -a 256 apps/desktop/dist/Renegade-<version>-arm64.dmg \
              apps/desktop/dist/Renegade-<version>-x64.dmg

# 3. create a GitHub Release tagged v<version> on github.com/sigmoidal/renegade
#    and attach both dmgs, then update `version` + both `sha256` in the cask.
```

For subsequent releases, `brew bump-cask-pr --version <v> --sha256 <arm>,<intel> renegade`
opens the version/checksum bump for you (or automate it on each GitHub Release
with the `macauley/action-homebrew-bump-cask` Action — it needs a Personal
Access Token, not the default `GITHUB_TOKEN`).

## Install (end users)

```bash
brew install --cask sigmoidal/renegade/renegade
# or:
brew tap sigmoidal/renegade
brew install --cask renegade
```

## ⚠️ Signing is the gate

- **Unsigned** dmgs install from your own tap but require a one-time
  **right-click → Open** (Gatekeeper). The old `--no-quarantine` bypass was
  deprecated in Homebrew 5.0 and is being removed — don't rely on it.
- A **clean** `brew install` (no prompt) and any future listing in the official
  `homebrew/cask` tap require **Developer ID signing + Apple notarization**.
  Homebrew is disabling all Gatekeeper-failing casks in the official tap on
  **2026-09-01**. Flip `notarize:` on in `apps/desktop/electron-builder.yml`
  once you have a Developer ID — no other changes needed.

## Uninstall

```bash
brew uninstall --cask renegade          # removes the app
brew uninstall --zap --cask renegade    # also clears caches/prefs/Ollama binary
```

`--zap` intentionally **keeps your conversation vault and downloaded models**
(`~/Library/Application Support/Renegade/{vault,models}`). Delete those by hand
if you really want them gone.
