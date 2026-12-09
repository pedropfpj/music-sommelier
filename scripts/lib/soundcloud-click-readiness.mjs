// Shared QA click precondition only. Audio/identity acceptance remains in the audit validators.
export function soundCloudSingleClickReadiness({ sample, observed, expectedIdentity } = {}) {
  const observedSound = observed?.widgetAvailable === true && observed?.sound != null && sample != null;
  const identityConfirmed = Boolean(observedSound && typeof expectedIdentity === 'string' && expectedIdentity &&
    Array.isArray(sample.currentSoundIds) && sample.currentSoundIds.includes(expectedIdentity));
  const pausedConfirmed = sample?.paused === true && observed?.paused === true;
  // A timed-out getter is null. Never coerce that unknown position to zero.
  const positionKnown = typeof observed?.position === 'number' && Number.isFinite(observed.position) && observed.position >= 0 &&
    typeof sample?.time === 'number' && Number.isFinite(sample.time) && sample.time >= 0;
  const allowClick = identityConfirmed && pausedConfirmed && positionKnown;
  const reason = !identityConfirmed ? 'wait_for_confirmed_expected_identity' :
    observed?.paused === false || sample?.paused === false ? 'observe_already_playing_without_click' :
    !pausedConfirmed ? 'wait_for_confirmed_paused_state' :
    !positionKnown ? 'wait_for_finite_position' : 'ready_for_existing_single_ui_click';
  return { allowClick, identityConfirmed, pausedConfirmed, positionKnown, reason };
}
