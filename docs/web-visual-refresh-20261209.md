# Graphite web interface — 2026-12-09

The web app now uses the approved dark graphite and turquoise interface, with the existing Sonic Search logo, five visible navigation destinations, and a transparent music-card surface. Library, DJs, Journal, and Profile use the same typography and spacing. Mobile navigation keeps labels visible; discovery search, genre selection, and all 180 style buttons provide at least 44px touch targets.

Active web panels render their real geometry before navigation measures them. This fixes the desktop Profile heading being scrolled above the sticky header when the old `content-visibility:auto` optimization supplied a 540px placeholder. The regression was reproduced before the fix, and the layout check now requires the Profile heading to appear below the header.

The style picker reads the app's real select options and preserves all 180 styles in their eight existing groups. Search and genre filtering work together, and changing a style preserves the listener's other filters. A style choice retains ready-preview hydration and exact-recording resolution. The bridge regression that could select an unresolved Psybient provider ID is covered by a test using the actual production catalog rows.

Swipe feedback commits through the existing recommendation and playback pipeline. An inert, temporary visual copy slides away while the real next card enters; no animation timer delays Safari audio activation. Vertical scrolling, cancelled or stale gestures, multiple pointers, and repeated keyboard events cannot submit an accidental second vote. Reduced-motion preferences suppress the decorative animation.

Artwork prioritizes available track/album covers on the web. A request token prevents a late image response from replacing the current recording's image. Known Apple artwork URLs can use a larger image, with the original image retained as a fallback. Missing artwork displays an honest fallback. Native build transforms remove the web-only styles, scripts, and added font families; no native binary is released by this change.

## Interface and regression validation

- `verify-web-visual-refresh.mjs`: 75 navigation layouts plus 15 populated-card layouts in each of Chromium and WebKit. Covers five destinations, Portuguese/English/Spanish, widths 320/393/768/844/1440, and a 844×390 landscape viewport. Verifies no horizontal overflow, real 180-style coverage, eight open groups, touch sizes, combined search/category keyboard behavior, volume changes and Escape focus, and the Help screen hiding/restoring the app. Populated cards use an actual eligible catalog recording with playback disabled, and verify separate vote/next rows, non-overlapping targets, and the approved action hierarchy. Music APIs are fixtures in this test; it is not audio evidence.
- `test-web-swipe-refresh.mjs`: real catalog and feedback functions, with offline provider/image fixtures; gesture cancellation, one committed vote, next-card selection, reduced motion, stale artwork, original-size artwork fallback, and missing artwork.
- Native guard fixtures exercise eight explicit native/simulation entry modes in each browser engine. `test-web-native-asset-isolation.mjs` executes the real native index transform.
- Recommendation ranking, recording history, variety, no-repeat fallbacks, suggestion queues, saved-library playback isolation, BPM round trips, and preview ownership/context retain their dedicated checks.

Older test fixtures were repaired without changing production behavior: the explicit-preview fixture lacked current renderer context variables; anonymous recording history still expected an obsolete 50-item window instead of 96; the empty-style UI fixture left a reviewed Full-On Morning source available to rehydrate it and now uses a genuinely empty style fixture. Each failure was reproduced against the starting commit before updating the fixture.

## Audio acceptance

Audio acceptance is recorded separately from interface fixtures. It requires actual audible playback advancing by at least one second for the selected style, with recording/player ownership checks. Candidate assets and catalog sources are hashed before and after the run. Anonymous music lookups may use the existing production public APIs; account, feedback, analytics, and other app writes are blocked by the QA browser harness.

The acceptance harness now avoids clicking a provider's play/pause toggle while its audio is already playing or pending. Six isolated control cases reproduced the earlier accidental-pause behavior and verified the guard. Playback-duration and recording-identity acceptance criteria are unchanged; this harness check is not music-playback evidence.

The complete WebKit/iPhone 13 emulation campaign exercised all 180 styles on commit `91044411`: **117 previews satisfied the strict playback criteria; 63 did not**. No retries or first failures were erased. Of the unconfirmed cases, 52 had loaded, owned native media that paused before one second; eight had iframe totals above one second without satisfying the required live/delta evidence; three lacked other required progress evidence. Causes remain undetermined. The same Kiwa/Phat Cat Apple preview also paused in minimal WebKit HTML without Sonic code and without another QA audio browser. This does not establish the cause of every interruption or certify all previews.

The campaign decoded 161 matching covers; 19 sampled recordings had no image decoded within the observation window. No artist portraits were selected instead of covers. All 32 referenced JS/CSS assets and 211 catalog JSON sources remained unchanged. There were zero JavaScript or integrity errors. Separate four-style desktop/mobile smokes decoded all eight covers at 600–700px; strict audio acceptance was 1/4 in installed Chrome and 2/4 in WebKit. No complete Chromium 180-style pass is claimed.

Search endpoints were paused after quota errors. SoundCloud reported `daily_music_api_limit_reached`; YouTube reported `youtube_search_failed`. The QA proxy did not forward `Retry-After`, so its absence in the harness is not evidence that upstream omitted it. No quotas or identities were reset. These client-specific QA limits do not establish availability for all site users.

## Final visual correction and production verification

Real populated screenshots exposed a mobile action overlap: the old three-column named grid survived the new two-column layout. Commit `26606fc1` replaces the grid areas explicitly, assigns the promoted Like button its own area, highlights Like, and makes Next Track a compact secondary action. The regression was reproduced before the correction. Only `web-visual-refresh.css` and its cache query in the public HTML changed; application/playback JavaScript is byte-identical to `91044411`. The stylesheet revision is `20261209graphite3b`, while the JavaScript build remains `20261209graphite3`.

After this correction, all 150 navigation and 30 populated-card layout cases passed. Focused Chrome/WebKit checks loaded both real 700px covers and confirmed no overlap with 44–50px action targets; strict audio acceptance was 1/2. These additional cases remain separate from the 117/180 result.

Production at [sonicsearch.app](https://sonicsearch.app) was verified against all 35 public HTML/JS/CSS/catalog-manifest/logo files. A subsequent real Guest smoke passed all four Chromium/WebKit desktop/mobile scenarios: 20 navigation clicks, Help/return, Volume/Escape focus, complete 180-style selection, and headings below the sticky header. The real news-feed endpoint returned HTTP 200 with eight matching news cards in each scenario. There were no JavaScript errors, missing local assets, or horizontal overflow. Account/analytics writes and rate-limited music searches stayed blocked; this smoke makes no music-playback claim.

Sanitized results and evidence hashes are in `web-visual-refresh-20261209.validation.json`. Browser/device emulation does not replace a physical phone test; no physical-phone result was supplied during this release. Audio approval remains incomplete, rather than being inferred from successful covers, loaded media, or interface checks.
