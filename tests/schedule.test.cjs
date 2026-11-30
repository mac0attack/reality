const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../schedule-core.js');

function show(episodes, streaming = { provider: 'Peacock', market: 'US', delayDays: 1 }) {
  return { id: 1, name: 'Test Show', status: 'Running', episodes, streaming };
}
function episode(id, airdate, season = 1, number = 1) {
  return { id, airdate, season, number, name: 'Episode' };
}

test('streams on next calendar day without timezone or year rollover errors', () => {
  const item = show([episode(1, '2026-12-31')]);
  assert.equal(core.streamingEpisodes(item)[0].date, '2027-01-01');
  assert.equal(core.streamingEpisodes(show([episode(2, '2026-12-31')], {
    provider: '9Now', market: 'AU', delayDays: 0
  }))[0].date, '2026-12-31');
});

test('coming soon starts one calendar month before premiere; calendar starts seven days before', () => {
  const item = show([episode(1, '2026-12-09')]);
  assert.equal(core.comingSoon(item, '2026-11-09'), null);
  assert.equal(core.comingSoon(item, '2026-11-10'), '2026-12-10');
  assert.deepEqual(core.calendarEntries(item, '2026-11-22'), []);
  assert.equal(core.calendarEntries(item, '2026-11-29')[0].context, 'Season starts');
  assert.equal(core.calendarEntries(item, '2026-12-06')[0].context, 'This week');
  assert.equal(core.comingSoon(item, '2026-12-10'), null);
});

test('all weekly releases show, and reunions extend the post-season window', () => {
  const item = show([
    episode(1, '2026-11-02'), episode(2, '2026-11-04', 1, 2),
    episode(3, '2026-11-11', 1, null)
  ]);
  assert.equal(core.calendarEntries(item, '2026-11-01').length, 2);
  assert.equal(core.calendarEntries(item, '2026-12-06')[0].date, '2026-11-12');
  assert.deepEqual(core.calendarEntries(item, '2026-12-13'), []);
  assert.equal(core.isRecent(item, '2027-01-01'), true);
});

test('season-zero reunions extend their season instead of a decades-long specials season', () => {
  const item = show([
    episode(1, '2020-01-01', 1), episode(2, '2020-01-20', 0, null),
    episode(3, '2026-11-01', 2), episode(4, '2026-11-20', 0, null)
  ]);
  const entries = core.calendarEntries(item, '2026-12-13');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].season, 2);
  assert.equal(entries[0].date, '2026-11-21');
  assert.deepEqual(core.calendarEntries(item, '2026-12-27'), []);
});

test('calendar-month windows clamp month ends and include the 26-month boundary', () => {
  assert.equal(core.addMonths('2024-03-31', -1), '2024-02-29');
  assert.equal(core.addMonths('2025-01-31', 1), '2025-02-28');
  const item = show([episode(1, '2024-09-28')]);
  assert.equal(core.isRecent(item, '2026-11-29'), true);
  assert.equal(core.isRecent(item, '2026-11-30'), false);
  assert.equal(core.isRecent(show([episode(2, '2027-06-01')]), '2026-11-29'), true);
});

test('current calendar drops a finished season on the exact one-month expiry, even midweek', () => {
  const item = show([episode(1, '2026-10-30')]);
  assert.equal(core.calendarEntries(item, '2026-11-29', '2026-11-30').length, 1);
  assert.deepEqual(core.calendarEntries(item, '2026-11-29', '2026-12-01'), []);
});

test('unknown providers never fabricate streaming dates; explicit batch overrides supersede air dates', () => {
  const unknown = show([episode(1, '2026-11-01')], { provider: null, delayDays: null });
  assert.deepEqual(core.calendarEntries(unknown, '2026-11-01'), []);
  assert.equal(core.isRecent(unknown, '2026-11-29'), true);
  const imported = show([
    { ...episode(1, '2026-07-01'), streamingDate: '2026-11-20' },
    episode(2, '2026-07-02')
  ], { provider: 'Peacock', market: 'US', delayDays: null });
  assert.equal(core.streamingEpisodes(imported).length, 1);
  assert.equal(core.calendarEntries(imported, '2026-11-15')[0].date, '2026-11-20');
});

test('saved removals survive reload and can be restored without creating duplicates', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const item = show([episode(1, '2026-11-01')]);
  const preferences = core.loadPreferences(storage);
  assert.equal(core.selectedShows([item], preferences, '2026-11-29').length, 1);
  core.removeSelection(preferences, 1);
  storage.setItem('rtvPreferencesV2', JSON.stringify(preferences));
  const restored = core.loadPreferences(storage);
  assert.deepEqual(core.selectedShows([item], restored, '2026-11-29'), []);
  core.addSelection(restored, item, [item]);
  core.addSelection(restored, item, [item]);
  assert.equal(restored.added.length, 0);
  assert.equal(core.selectedShows([item], restored, '2026-11-29').length, 1);
  const custom = { ...item, id: 2 };
  core.addSelection(restored, custom, [item]);
  core.addSelection(restored, custom, [item]);
  assert.equal(restored.added.length, 1);
});

test('legacy removals migrate and malformed or inaccessible storage does not break defaults', () => {
  const storage = { getItem: key => key === 'rtvDeletedShows' ? '["atlanta"]' : null };
  assert.deepEqual(core.loadPreferences(storage).removed, ['597']);
  assert.deepEqual(core.loadPreferences({ getItem: () => '{' }).removed, []);
  assert.deepEqual(core.loadPreferences({ getItem: () => { throw Error('blocked'); } }).added, []);
  assert.equal(core.parseDate('2026-02-30'), null);
});

test('market visibility follows streaming availability, not the edition origin', () => {
  const preferences = { version: 2, removed: [], added: [] };
  const entries = [
    { ...show([episode(1, '2026-11-01')]), id: 1, country: 'SE' },
    { ...show([episode(2, '2026-11-01')], { provider: 'TV4 Play', market: 'SE', delayDays: 0 }), id: 2, country: 'US' },
    { ...show([episode(3, '2026-11-01')], { provider: 'Netflix', market: 'Global', delayDays: 0 }), id: 3, country: 'IT' },
    { ...show([episode(4, '2026-11-01')], { provider: '9Now', market: 'AU', delayDays: 0 }), id: 4 },
    { ...show([episode(5, '2026-11-01')], { provider: 'BBC iPlayer', market: 'GB', delayDays: 0 }), id: 5 },
    { ...show([episode(6, '2026-11-01')], { provider: 'Prime Video', market: 'International', delayDays: 0 }), id: 6 },
    { ...show([episode(7, '2026-11-01')], { provider: null, market: 'US', delayDays: null }), id: 7 }
  ];
  preferences.added = [entries[1]];
  assert.deepEqual(core.selectedShows(entries, preferences, '2026-11-29').map(entry => entry.id), [1, 3, 4, 5]);
  assert.equal(preferences.added[0].id, 2, 'Hidden custom selections must not be deleted');
  assert.deepEqual(core.supportedMarkets(entries[2]), ['US', 'UK', 'Australia']);
  assert.deepEqual(core.supportedMarkets(entries[4]), ['UK']);
});

test('known providers with unverified release dates never use recent broadcasts as streaming recency', () => {
  const item = show([episode(1, '2026-11-01')], { provider: 'Peacock', market: 'US', delayDays: null });
  item.status = 'Ended';
  assert.equal(core.isRecent(item, '2026-11-29'), false);
  item.status = 'Running';
  assert.equal(core.isRecent(item, '2026-11-29'), true);
  assert.deepEqual(core.calendarEntries(item, '2026-11-01'), []);
});

test('a delayed legacy restore respects both canonical and legacy removals made while loading', () => {
  const item = show([episode(1, '2026-11-01')]);
  const preferences = { version: 2, removed: [], added: [{ id: 'legacy', name: item.name }] };
  const removedBefore = new Set(preferences.removed);
  core.removeSelection(preferences, item.id);
  core.restoreSelection(preferences, 'legacy', item, [item], removedBefore);
  assert.deepEqual(preferences.removed, ['1']);
  assert.deepEqual(preferences.added, []);
  preferences.added = [{ id: 'legacy', name: item.name }];
  core.removeSelection(preferences, 'legacy');
  core.restoreSelection(preferences, 'legacy', item, [item], removedBefore);
  assert.deepEqual(preferences.added, []);
});

test('legacy additions can intentionally restore previously removed defaults without duplicates', () => {
  const item = show([episode(1, '2026-11-01')]);
  const preferences = { version: 2, removed: ['1'], added: [{ id: 'legacy', name: item.name }] };
  core.restoreSelection(preferences, 'legacy', item, [item], new Set(['1']));
  assert.deepEqual(preferences.removed, []);
  assert.deepEqual(preferences.added, []);
  assert.equal(core.selectedShows([item], preferences, '2026-11-29').length, 1);
});

test('compact preferences retain recent schedule history, season anchors, and reunion grouping', () => {
  const item = show([
    episode(1, '2015-01-01'),
    episode(2, '2015-02-01', 1, 2),
    episode(3, '2024-08-01', 2),
    episode(4, '2024-08-15', 2, 2),
    episode(5, '2026-10-01', 2, 3),
    episode(6, '2026-11-20', 0, null),
    episode(7, '2026-12-02', 3)
  ]);
  item.summary = 'x'.repeat(100000);
  item.episodes.forEach(ep => { ep.summary = 'y'.repeat(10000); });
  const preferences = { version: 2, removed: ['99'], added: [item] };
  const snapshot = JSON.parse(JSON.stringify(core.preferenceSnapshot(preferences, '2026-11-29')));
  const restored = snapshot.added[0];
  assert.deepEqual(restored.episodes.map(ep => ep.id), [3, 5, 6, 7]);
  assert.equal(restored.summary, undefined);
  assert(restored.episodes.every(ep => ep.summary === undefined));
  assert(JSON.stringify(snapshot).length < JSON.stringify(preferences).length / 100);
  for (const week of ['2026-09-27', '2026-11-15', '2026-11-29', '2026-12-06']) {
    assert.deepEqual(core.calendarEntries(restored, week), core.calendarEntries(item, week)
      .map(({ summary, ...ep }) => ep));
  }
  assert.equal(core.comingSoon(restored, '2026-11-29'), core.comingSoon(item, '2026-11-29'));
  assert.equal(item.episodes.length, 7, 'Saving must not trim the live catalog');
});
