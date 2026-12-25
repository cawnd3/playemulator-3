PlayEmulator 3 1.0.11

- Cleaned up the boot logo: removed the white flash/outline sweeping across the logo and the duplicate "PlayEmulator 3" text underneath it, leaving a clean cinematic monogram reveal.
- Added a live regional New Year countdown in the top-left corner of the XMB. It uses your device's local timezone (including DST), ticks every second, shows days/hours/minutes/seconds and your UTC offset, and switches to a festive style with New Year themes.
- Bug fixes:
  - Gamepad right direction was stuck pressed during navigation (now only triggers on actual right input).
  - Voice call status polling dropped the `callId` query parameter, so call status/answer detection failed.
  - Fixed garbled Cyrillic error messages returned by the account API.
  - Fixed a stray character in local game subtitle labels.

## Files

- `PlayEmulator-3-Setup-1.0.11.exe` — Windows installer (x64).
- `PlayEmulator-3-Portable-1.0.11.exe` — portable version, no installation required.

## Links

- Website: https://playemulator-3.playemulator-3.workers.dev/
- Registration: https://playemulator-3.playemulator-3.workers.dev/#register

PlayEmulator 3 is in no way affiliated with PlayStation and is not endorsed by Sony Interactive Entertainment. PlayStation is a trademark of its respective owner.
