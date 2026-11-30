(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ScheduleCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const legacyIds = {
    atlanta: 597, rhode: 88426, '90day': 26534, belowdeck: 57042,
    '90single': 53727, valley: 74090, hospitality: 64702, bevhills: 745,
    ladies: 3070, charm: 3248
  };

  function parseDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
    const date = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
  }

  function dateKey(date) { return date.toISOString().slice(0, 10); }

  function addMonths(value, count) {
    const date = parseDate(value);
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + count);
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, last));
    return dateKey(date);
  }

  function addDays(value, count) {
    const date = parseDate(value);
    date.setUTCDate(date.getUTCDate() + count);
    return dateKey(date);
  }

  function streamingEpisodes(show) {
    if (!show.streaming?.provider) return [];
    return (show.episodes || []).flatMap(episode => {
      if (!episode.streamingDate && show.streaming.delayDays == null) return [];
      const value = episode.streamingDate || episode.airdate;
      if (!parseDate(value)) return [];
      const date = episode.streamingDate ? value : addDays(value, show.streaming.delayDays);
      return [{ ...episode, date }];
    }).sort((a, b) => a.date.localeCompare(b.date) || (a.number || 0) - (b.number || 0));
  }

  function isRecent(show, today) {
    const streamed = streamingEpisodes(show);
    if (show.streaming?.provider && !streamed.length) {
      return show.status === 'Running' || show.status === 'In Development';
    }
    // Unknown streaming schedules stay explicitly unverified, not silently mapped to Peacock.
    const dates = streamed.length ? streamed.map(ep => ep.date) :
      (show.episodes || []).map(ep => ep.airdate).filter(value => parseDate(value));
    if (!dates.length) return show.status === 'Running' || show.status === 'In Development';
    return dates.some(date => date >= addMonths(today, -26));
  }

  function calendarEntries(show, weekStart, asOf) {
    const episodes = streamingEpisodes(show).map(ep => ({ ...ep }));
    const premieres = new Map();
    episodes.filter(ep => ep.season > 0).forEach(ep => {
      if (!premieres.has(ep.season)) premieres.set(ep.season, ep.date);
    });
    episodes.filter(ep => ep.season === 0).forEach(ep => {
      const season = [...premieres.entries()].filter(([, date]) => date <= ep.date)
        .sort((a, b) => b[1].localeCompare(a[1]))[0]?.[0];
      if (season != null) ep.season = season;
    });
    const weekEnd = addDays(weekStart, 6);
    const seasons = new Map();
    for (const episode of episodes) {
      if (!seasons.has(episode.season)) seasons.set(episode.season, []);
      seasons.get(episode.season).push(episode);
    }
    const entries = [];
    for (const group of seasons.values()) {
      const first = group[0], last = group[group.length - 1];
      if (weekEnd < addDays(first.date, -7) || weekStart > addMonths(last.date, 1)) continue;
      if (asOf >= weekStart && asOf <= weekEnd && asOf > addMonths(last.date, 1)) continue;
      const releases = group.filter(ep => ep.date >= weekStart && ep.date <= weekEnd);
      if (releases.length) {
        entries.push(...releases.map(ep => ({ ...ep, context: 'This week' })));
      } else {
        const boundary = weekEnd < first.date ? first :
          [...group].reverse().find(ep => ep.date < weekStart) || first;
        entries.push({ ...boundary, context: weekEnd < first.date ? 'Season starts' :
          weekStart > last.date ? 'Latest listed season release' : 'Recent release; next date unannounced' });
      }
    }
    return entries.filter((ep, index) => entries.findIndex(other => other.id === ep.id) === index);
  }

  function readArray(storage, key) {
    try {
      const value = JSON.parse(storage.getItem(key) || '[]');
      return Array.isArray(value) ? value : [];
    } catch { return []; }
  }

  function comingSoon(show, today) {
    const starts = new Map();
    streamingEpisodes(show).forEach(ep => {
      if (!starts.has(ep.season)) starts.set(ep.season, ep.date);
    });
    return [...starts.values()].find(date => date > today && today >= addMonths(date, -1)) || null;
  }

  function loadPreferences(storage) {
    try {
      const saved = JSON.parse(storage.getItem('rtvPreferencesV2'));
      if (saved?.version === 2 && Array.isArray(saved.removed) && Array.isArray(saved.added)) {
        return { version: 2, removed: saved.removed.map(String), added: saved.added.filter(s => s && s.id && s.name) };
      }
    } catch {}
    return {
      version: 2,
      removed: readArray(storage, 'rtvDeletedShows').map(id => String(legacyIds[id] || id)),
      added: readArray(storage, 'rtvAddedShows').filter(show => show && show.name)
    };
  }

  function selectedShows(catalog, preferences, today) {
    const merged = new Map(catalog.map(show => [String(show.id), show]));
    preferences.added.forEach(show => merged.set(String(show.id), merged.get(String(show.id)) || show));
    return [...merged.values()].filter(show =>
      !preferences.removed.includes(String(show.id)) && hasSupportedMarket(show) && isRecent(show, today));
  }

  function supportedMarkets(show) {
    const rule = show.streaming;
    if (!rule?.provider) return [];
    const markets = rule.markets || [rule.market];
    if (markets.includes('Global')) return ['US', 'UK', 'Australia'];
    return [...new Set(markets.map(market => ({ US: 'US', GB: 'UK', UK: 'UK', AU: 'Australia' })[market])
      .filter(Boolean))];
  }

  function hasSupportedMarket(show) { return supportedMarkets(show).length > 0; }

  function addSelection(preferences, show, catalog) {
    const id = String(show.id);
    preferences.removed = preferences.removed.filter(value => value !== id);
    if (!catalog.some(entry => String(entry.id) === id) &&
        !preferences.added.some(entry => String(entry.id) === id)) preferences.added.push(show);
  }

  function removeSelection(preferences, id) {
    id = String(id);
    if (!preferences.removed.includes(id)) preferences.removed.push(id);
    preferences.added = preferences.added.filter(show => String(show.id) !== id);
  }

  function restoreSelection(preferences, savedId, entry, catalog, removedBefore) {
    if (!preferences.added.some(show => String(show.id) === String(savedId))) return;
    preferences.added = preferences.added.filter(show => String(show.id) !== String(savedId));
    const id = String(entry.id);
    if (preferences.removed.includes(id) && !removedBefore.has(id)) return;
    addSelection(preferences, entry, catalog);
  }

  function preferenceSnapshot(preferences, today) {
    return {
      version: 2, removed: preferences.removed,
      added: preferences.added.map(show => {
        const episodes = (show.episodes || []).map(episode => {
          const date = episode.streamingDate || (parseDate(episode.airdate) && show.streaming?.provider &&
            show.streaming.delayDays != null ? addDays(episode.airdate, show.streaming.delayDays) : episode.airdate);
          return { episode, date };
        }).filter(item => parseDate(item.date)).sort((a, b) =>
          a.date.localeCompare(b.date) || (a.episode.number || 0) - (b.episode.number || 0));
        const kept = new Set(episodes.filter(item => item.date >= addMonths(today, -26)));
        const previous = [...episodes].reverse().find(item => item.date < today);
        if (previous) kept.add(previous);
        const premieres = new Map();
        episodes.filter(item => item.episode.season > 0).forEach(item => {
          if (!premieres.has(item.episode.season)) premieres.set(item.episode.season, item);
        });
        // Preserve season starts so compact snapshots do not invent premieres or orphan reunions.
        [...kept].forEach(item => {
          const premiere = item.episode.season > 0 ? premieres.get(item.episode.season) :
            [...premieres.values()].reverse().find(start => start.date <= item.date);
          if (premiere) kept.add(premiere);
        });
        return {
          id: show.id, name: show.name, country: show.country, language: show.language,
          status: show.status, url: show.url, franchise: show.franchise, streaming: show.streaming,
          episodes: episodes.filter(item => kept.has(item)).map(({ episode: ep }) => ({
            id: ep.id, season: ep.season, number: ep.number, name: ep.name,
            airdate: ep.airdate, streamingDate: ep.streamingDate
          }))
        };
      })
    };
  }

  return { parseDate, dateKey, addMonths, addDays, streamingEpisodes, isRecent,
    calendarEntries, comingSoon, loadPreferences, selectedShows, supportedMarkets, hasSupportedMarket,
    addSelection, removeSelection, restoreSelection, preferenceSnapshot, legacyIds };
});
