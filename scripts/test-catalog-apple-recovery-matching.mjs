import assert from 'node:assert/strict';
import {selectRecoveryCandidate,isFreshResearchCache} from './collect-catalog-apple-recovery.mjs';
const row={artist:'Research Fixture',song:'A Track (Original Mix)',duration_sec:'360',label:'A Record Label',album_title:'Known Release'};
const candidate={kind:'song',trackId:123,artistName:row.artist,trackName:row.song,trackTimeMillis:360000,
 trackViewUrl:'https://music.apple.com/us/song/a-track-original-mix/123',previewUrl:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/exact.m4a',artworkUrl100:'https://is1-ssl.mzstatic.com/exact.jpg',collectionName:'Known Release'};
assert.equal(selectRecoveryCandidate(row,[candidate]).status,'metadata_matched_candidate');
for(const mutation of [{artistName:'Other Artist'},{trackName:'A Track (Radio Edit)'},{trackName:'A Track'},{trackTimeMillis:365000},{trackId:124},{trackViewUrl:'https://music.apple.com/us/artist/a-track/123'},{trackViewUrl:'https://music.apple.com/us/album/a-release/123'},{previewUrl:'https://example.test/exact.m4a'},{kind:'music-video'},{artworkUrl100:''}]){
 assert.equal(selectRecoveryCandidate(row,[{...candidate,...mutation}]).candidate,undefined);
}
assert.equal(selectRecoveryCandidate({...row,duration_sec:''},[candidate]).status,'missing_original_duration');
const other={...candidate,trackId:124,trackViewUrl:'https://music.apple.com/us/song/a-track-original-mix/124',previewUrl:'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/different.m4a',collectionName:'Another Release'};
assert.equal(selectRecoveryCandidate({...row,album_title:'',label:'Known Release'},[candidate,other]).status,'ambiguous_provider_editions_requires_review','A label must not be treated as an album');
assert.equal(selectRecoveryCandidate(row,[candidate,other]).selection,'exact_known_release_name_and_duration');
assert.equal(selectRecoveryCandidate({...row,album_title:''},[candidate,{...other,previewUrl:candidate.previewUrl}]).selection,'identical_provider_preview_asset_across_editions');
const now=Date.now(),cached={artist:'Fixture',url:'https://itunes.apple.com/search?fixture',status:200,results:[],checkedAt:new Date(now-1000).toISOString()};
assert.equal(isFreshResearchCache(cached,cached.artist,cached.url,now),true);
for(const update of [{checkedAt:new Date(now+1000).toISOString()},{checkedAt:'invalid'},{checkedAt:new Date(now-86400001).toISOString()},{status:403},{url:'https://example.test/'},{results:null}])assert.equal(isFreshResearchCache({...cached,...update},cached.artist,cached.url,now),false);
console.log('PASS: recovery research preserves full version/artist/duration, rejects unrelated URLs and ambiguous editions, and never establishes a cross-provider recording alias. Synthetic matching tests, no audio claim.');
