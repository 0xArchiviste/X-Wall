# Installing X-Wall

X-Wall isn't on the Chrome Web Store or Firefox Add-ons. You install it from a copy of this repository on your computer. That takes about two minutes in Chrome. In Firefox there's a quick way and a permanent way.

**Needs:** Chrome 111+ or Firefox 128+, and Git.

---

## 1. Get the code (once)

Keep it somewhere permanent: Chrome loads the extension from this folder every time it starts, so deleting or moving the folder removes the extension.

```powershell
git clone https://github.com/0xArchiviste/X-Wall "$env:USERPROFILE\X-Wall"
```

That creates `C:\Users\<you>\X-Wall`. The steps below call it **the X-Wall folder**.

---

## 2. Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the X-Wall folder (the one containing `manifest.json`).
4. Click the puzzle-piece icon in the toolbar and pin **X-Wall** so its icon is always visible.
5. Reload any open x.com tabs.

That's it. It stays installed across restarts.

**Updating:** run `git pull` in the X-Wall folder, then press the ↻ reload button on X-Wall's card in `chrome://extensions` and reload x.com.

---

## 3. Firefox

Regular Firefox only keeps add-ons that Mozilla has signed. You have two options:

| | Quick: temporary | Permanent: self-signed |
| --- | --- | --- |
| Time | 1 minute | About 10 minutes the first time |
| Survives a Firefox restart | No: reload it after each restart | Yes |
| Needs a Mozilla account | No | Yes (free) |

### 3a. Quick: temporary add-on

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. In the X-Wall folder, select **`manifest.json`**.
4. Give it access to X. Firefox asks before an add-on can read a site:
   - Open x.com, click the puzzle-piece (Extensions) icon in the toolbar, and choose **X-Wall → Always allow on x.com**, **or**
   - go to `about:addons` → X-Wall → **Permissions**, and switch on access for `x.com` (and `twitter.com`).
5. Reload x.com.

It disappears when Firefox quits. Repeat steps 1–3 next time (step 4 is remembered).

### 3b. Permanent: sign it privately with Mozilla

Mozilla signs add-ons for private use ("unlisted") automatically, usually within minutes. Nothing is published, and only you get the file.

1. **Create a free account** at [addons.mozilla.org](https://addons.mozilla.org) and sign in.
2. **Get API credentials** at <https://addons.mozilla.org/developers/addon/api/key/> → **Generate new credentials**. You get a JWT issuer (looks like `user:12345:67`) and a JWT secret. Treat the secret like a password: don't paste it anywhere public or commit it.
3. **Sign the add-on.** In PowerShell, in the X-Wall folder, set the two values for this window only and run the signer (Node.js needed; `npx` fetches Mozilla's `web-ext` tool):

   ```powershell
   cd "$env:USERPROFILE\X-Wall"
   $env:WEB_EXT_API_KEY = "user:12345:67"        # your JWT issuer
   $env:WEB_EXT_API_SECRET = Read-Host "JWT secret"
   npm run sign:firefox
   ```

   When it finishes, the signed file is in `web-ext-artifacts\` (for example `x_wall-0.2.0.xpi`).
4. **Install it.** Open `about:addons`, click the ⚙ gear → **Install Add-on From File…**, and pick the `.xpi`. Then allow x.com access as in step 4 of 3a.

**Updating:** `git pull`, raise `"version"` in `manifest.json` (Mozilla refuses to sign the same version twice), then repeat steps 3–4.

---

## 4. Check it works

1. Open <https://x.com/home> while logged in.
2. Click the X-Wall icon. The popup should say how many posts were hidden and how many accounts were located. The numbers grow as you scroll.
3. In your feed, hidden posts leave a one-line note: *Hidden by X-Wall · @handle · India*, with a **Show** button.
4. After you have visited x.com once, the popup takes on X's colours and font.

If nothing changes, see [Troubleshooting](USING.md#troubleshooting).

## Removing it

- **Chrome:** `chrome://extensions` → X-Wall → **Remove**.
- **Firefox:** `about:addons` → X-Wall → ⋯ → **Remove**.

Removing the extension also deletes its settings and location cache.
