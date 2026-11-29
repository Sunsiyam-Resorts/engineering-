# Device compatibility and physical acceptance

**No physical card/device/browser combination has been verified for this project.** The entries below are target configurations, not promises of compatibility.

| Target | What must be verified |
| --- | --- |
| Android | Phone NFC enabled; FIDO2-capable card with resident credentials; browser and OS expose external NFC security keys through WebAuthn; card remains in range throughout the native prompt. |
| iPhone | iPhone, OS and browser support the card's NFC FIDO2/security-key path and resident credentials; test native security-key selection and NFC prompts. An installed browser's WebAuthn behavior depends on its underlying platform integration. |
| Windows | Browser/Windows WebAuthn integration recognizes the exact USB NFC/FIDO2 reader and card combination. A generic PC/SC, CCID or UID reader is not automatically a CTAP/WebAuthn transport. Vendor drivers or a supported native FIDO integration may be necessary; this module does not install or provide one. |
| macOS | Browser/macOS WebAuthn integration exposes the exact reader/card as an external security key. Generic NFC smart-card reader access does not imply browser FIDO2 support; verify vendor integration. |

NFC tags, MIFARE-only cards, UID readers and legacy U2F-only authenticators do not satisfy discoverable FIDO2 authentication. Resident slots on a card are finite. Web NFC/NDEF is unrelated to CTAP2 communication and is deliberately not used. A site cannot force or prove the NFC transport from WebAuthn; USB/BLE alternatives exposed by the browser may also work. Stored `transports` are browser hints, never authentication factors.

The code requests cross-platform credentials, discourages UV, and explicitly requests `userVerificationOptional` credential protection for username-free discovery. A browser may ignore unsupported extensions or a card may impose a stronger policy. Some products require a PIN to create resident credentials or have always-UV settings. Hardware that requires UV for discovery cannot meet a strict no-PIN normal-login acceptance criterion even when the server uses `discouraged`. Do not weaken signature, RP, presence or origin checks to work around hardware constraints.

## Number-output readers

Explicitly enabled card-number login (including production) and the separate development simulator support a reader that types a 4–32-digit number into a focused input, including an optional Enter suffix. This uses keyboard input, not NFC/CTAP2 or Web NFC. Manual typing also works and is equally trusted. Readers needing a proprietary SDK or USB/serial driver rather than keyboard output are not integrated. No physical scan has been verified by the software tests. See the README for production `ENABLE_CARD_NUMBER_LOGIN` setup and the separate development test flag. Static numbers remain copyable and replayable; these readers do not use WebAuthn.

## Record an acceptance test for every combination

Record the exact card manufacturer/model/firmware, FIDO2 and resident-key capabilities, reader model/firmware/driver, device model, OS version, browser version, site HTTPS origin/RP ID, date and tester. Use a fresh credential, because credential-protection settings are chosen at creation time.

1. Open the deployed site directly in a secure top-level browser context. Verify a trusted certificate and the expected origin. Enroll using a real administrator session while the card holder is present.
2. Record registration prompts, including any PIN requirement; verify the new card appears with the correct label and owner. Repeat with a second card for the same account.
3. Sign out, clear the browser session, then choose **Login with NFC Card**. Select the external security-key path and physically tap the card. Do not enter a username. For the requested no-PIN normal flow, the browser must complete with user presence alone. Record all prompts and whether a PIN or biometric was requested.
4. Confirm the server session belongs to the right user. Repeat sign-out/login and test interruption, early card removal, cancelled prompts, absent cards and timeouts.
5. Try a card never enrolled for this RP. It must not authenticate. Revoke a registered card from an administrator session: its active sessions must stop working and fresh login must fail. A second active card must remain usable.
6. Confirm ordinary users cannot access enrollment/management APIs, and the physical card never exposes its private key. Review audit rows for enrollment, successful/failed login and revocation without recording cookie values.
7. Repeat the above across every supported OS/browser/reader/card combination and after relevant firmware/browser changes. Keep results with the release evidence. Until these steps pass, label the combination **unverified**.

## Primary references

- [SimpleWebAuthn supported-device guidance](https://simplewebauthn.dev/docs/advanced/supported-devices) directs integrators to platform support data; it does not certify a particular card/reader combination.
- [Yubico's resident-credential guide](https://developers.yubico.com/WebAuthn/WebAuthn_Developer_Guide/Resident_Keys.html) explains user handles and the credential-protection levels that govern discovery with/without UV.
- [FIDO CTAP 2.2 proposed standard](https://fidoalliance.org/specs/fido-v2.2-ps-20250228/fido-client-to-authenticator-protocol-v2.2-ps-20250228.pdf) defines authenticator discovery and credential-protection behavior.
- [W3C WebAuthn specification](https://www.w3.org/TR/webauthn/) defines the browser API, secure-context requirements, user presence and verification, origins and relying parties.
