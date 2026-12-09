import assert from 'node:assert/strict';
import { soundCloudSingleClickReadiness } from './lib/soundcloud-click-readiness.mjs';
const identity = 'https://soundcloud.com/example/exact-recording';
const make = () => ({ expectedIdentity: identity,
  sample: { currentSoundIds: [identity, 'https://api.soundcloud.com/tracks/2359606217'], paused: true, time: 0 },
  observed: { widgetAvailable: true, sound: { id: 2359606217, urn: 'soundcloud:tracks:2359606217' }, paused: true, position: 0 }
});
const cases = [];
function check(name, input, allowClick, reason) {
  const actual = soundCloudSingleClickReadiness(input);
  assert.equal(typeof actual.allowClick, 'boolean', name);
  assert.equal(actual.allowClick, allowClick, name);
  if (reason) assert.equal(actual.reason, reason, name);
  cases.push({ name, expectedAllowClick: allowClick, actual });
}
function changed(name, mutate, allowClick = false, reason) {
  const input = make(); mutate(input); check(name, input, allowClick, reason);
}
check('paused exact identity with valid zero position', make(), true, 'ready_for_existing_single_ui_click');
changed('paused exact identity after finite position', x => { x.observed.position = 125.5; x.sample.time = .1255; }, true);
changed('policy fields are observations only', x => { x.observed.sound.access = 'blocked'; x.observed.sound.streamable = false; x.observed.sound.policy = 'BLOCK'; }, true);
check('absent input', undefined, false);
changed('no normalized sample', x => { x.sample = null; });
changed('widget unavailable', x => { x.observed.widgetAvailable = false; });
changed('no current sound', x => { x.observed.sound = null; });
changed('no widget observation', x => { x.observed = null; });
changed('missing expected identity', x => { delete x.expectedIdentity; });
changed('empty expected identity', x => { x.expectedIdentity = ''; });
changed('empty current identities', x => { x.sample.currentSoundIds = []; });
changed('identity string cannot imitate ID array', x => { x.sample.currentSoundIds = identity; });
changed('same numeric ID and URN cannot override changed permalink', x => { x.sample.currentSoundIds = ['https://soundcloud.com/example/changed-permalink', 'https://api.soundcloud.com/tracks/2359606217']; });
changed('expected identity differs', x => { x.expectedIdentity += '-different'; });
changed('already playing is observed without click', x => { x.sample.paused = false; x.observed.paused = false; }, false, 'observe_already_playing_without_click');
changed('observed playing cannot be overridden by paused copy', x => { x.observed.paused = false; }, false, 'observe_already_playing_without_click');
changed('normalized playing cannot be overridden by paused observation', x => { x.sample.paused = false; }, false, 'observe_already_playing_without_click');
changed('pause getter timeout remains unknown', x => { x.observed.paused = null; x.sample.paused = null; }, false, 'wait_for_confirmed_paused_state');
changed('observed pause unknown', x => { x.observed.paused = null; });
changed('normalized pause unknown', x => { x.sample.paused = undefined; });
changed('pause string is not confirmed boolean', x => { x.sample.paused = 'true'; x.observed.paused = 'true'; });
for (const [label, value] of [['null', null], ['undefined', undefined], ['NaN', NaN], ['Infinity', Infinity], ['negative', -1], ['string-zero', '0']]) {
  changed('raw position ' + label + ' cannot become valid zero', x => { x.observed.position = value; }, false, 'wait_for_finite_position');
}
for (const [label, value] of [['null', null], ['undefined', undefined], ['NaN', NaN], ['Infinity', Infinity], ['negative', -1], ['string-zero', '0']]) {
  changed('normalized time ' + label + ' is not finite position evidence', x => { x.sample.time = value; }, false, 'wait_for_finite_position');
}
console.log(JSON.stringify({ kind: 'offline-pure-readiness-guard-only', passed: true, testCount: cases.length,
  positiveCases: cases.filter(x => x.expectedAllowClick).length, negativeCases: cases.filter(x => !x.expectedAllowClick).length,
  browserRun: false, mediaRun: false, providerRequests: 0, cases }, null, 2));
