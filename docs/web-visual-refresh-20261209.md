# Graphite web interface — 2026-12-09

The web app now uses the approved dark graphite and turquoise interface, with the existing Sonic Search logo, five visible navigation destinations, and a transparent music-card surface. Library, DJs, Journal, and Profile use the same typography and spacing. Mobile navigation keeps labels visible; discovery search, genre selection, and all 180 style buttons provide at least 44px touch targets.

Active web panels render their real geometry before navigation measures them. This fixes the desktop Profile heading being scrolled above the sticky header when the old `content-visibility:auto` optimization supplied a 540px placeholder. The regression was reproduced before the fix, and the layout check now requires the Profile heading to appear below the header.

The style picker reads the app's real select options and preserves all 180 styles in their eight existing groups. Search and genre filtering work together, and changing a style preserves the listener's other filters. A style choice retains ready-preview hydration and exact-recording resolution. The bridge regression that could select an unresolved Psybient provider ID is covered by a test using the actual production catalog rows.

Swipe feedback commits through the existing recommendation and playback pipeline. An inert, temporary visual copy slides away while the real next card enters; no animation timer delays Safari audio activation. Vertical scrolling, cancelled or stale gestures, multiple pointers, and repeated keyboard events cannot submit an accidental second vote. Reduced-motion preferences suppress the decorative animation.

Artwork prioritizes available track/album covers on the web. A request token prevents a late image response from replacing the current recording's image. Known Apple artwork URLs can use a larger image, with the original image retained as a fallback. Missing artwork displays an honest fallback. Native build transforms remove the web-only styles, scripts, and added font families; no native binary is released by this change.

## Interface and regression validation

- `verify-web-visual-refresh.mjs`: 75 layouts each in Chromium and WebKit, covering five destinations, Portuguese/English/Spanish, widths 320/393/768/844/1440, and a 844×390 landscape viewport. Verifies no horizontal overflow, real 180-style coverage, eight open groups, touch sizes, combined search/category keyboard behavior, volume changes and Escape focus, and the Help screen hiding/restoring the app. Music APIs are fixtures in this layout test; it is not audio evidence.
- `test-web-swipe-refresh.mjs`: real catalog and feedback functions, with offline provider/image fixtures; gesture cancellation, one committed vote, next-card selection, reduced motion, stale artwork, original-size artwork fallback, and missing artwork.
- Native guard fixtures exercise eight explicit native/simulation entry modes in each browser engine. `test-web-native-asset-isolation.mjs` executes the real native index transform.
- Recommendation ranking, recording history, variety, no-repeat fallbacks, suggestion queues, saved-library playback isolation, BPM round trips, and preview ownership/context retain their dedicated checks.

Older test fixtures were repaired without changing production behavior: the explicit-preview fixture lacked current renderer context variables; anonymous recording history still expected an obsolete 50-item window instead of 96; the empty-style UI fixture left a reviewed Full-On Morning source available to rehydrate it and now uses a genuinely empty style fixture. Each failure was reproduced against the starting commit before updating the fixture.

## Audio acceptance

Audio acceptance is recorded separately from interface fixtures. It requires actual audible playback advancing by at least one second for the selected style, with recording/player ownership checks. Candidate assets and catalog sources are hashed before and after the run. Anonymous music lookups may use the existing production public APIs; account, feedback, analytics, and other app writes are blocked by the QA browser harness.

The acceptance harness now avoids clicking a provider's play/pause toggle while its audio is already playing or pending. Six isolated control cases reproduced the earlier accidental-pause behavior and verified the guard. Playback-duration and recording-identity acceptance criteria are unchanged; this harness check is not music-playback evidence.

Final results and the deployed commit are added to the release evidence after the playback campaign and production verification. Browser/device emulation does not replace testing on a physical phone. Third-party media availability and quotas remain external dependencies.
