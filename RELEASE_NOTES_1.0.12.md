PlayEmulator 3 1.0.12

- Fixed the missing startup sequence: the warning screen and cinematic PS3-style Cold Boot now always play properly. Previously, a single click or key press triggered two boot handlers at once (on `#boot` and on `window`), advancing from the warning straight to the XMB before the Cold Boot could render. Boot input is now debounced and handled in one place, so one press starts the Cold Boot and it plays for its full duration (or can be skipped with a second press).
- Keeps the clean boot logo from 1.0.11: no white outline/glint sweeping across the logo and no duplicate text underneath, plus the regional New Year countdown in the top-left corner.

## Files

- `PlayEmulator-3-Setup-1.0.12.exe` — Windows installer (x64).
- `PlayEmulator-3-Portable-1.0.12.exe` — portable version, no installation required.

## Links

- Website: https://playemulator-3.playemulator-3.workers.dev/
- Registration: https://playemulator-3.playemulator-3.workers.dev/#register

PlayEmulator 3 is in no way affiliated with PlayStation and is not endorsed by Sony Interactive Entertainment. PlayStation is a trademark of its respective owner.
