/* global ScheduleCore */
(function () {
  'use strict';
  const core = ScheduleCore;
  const $ = id => document.getElementById(id);
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  let weekStart = core.addDays(today, -core.parseDate(today).getUTCDay());
  let catalog = [];
  let providerFilter = '';
  let renderedShows = null;
  let renderedCalendarShows = null;
  let renderedWeekStart = '';
  const sameShows = (previous, current) => previous && previous.length === current.length &&
    previous.every((show, index) => show === current[index]);
  let storage;
  try {
    storage = window.localStorage;
    const probe = 'rtvStorageProbe';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
  } catch {
    storage = { getItem: () => null, setItem: () => {} };
    storageWarning();
  }
  let preferences = core.loadPreferences(storage);

  function storageWarning() {
    $('storage-status').hidden = false;
    $('storage-status').textContent = 'Browser storage is unavailable. Changes work for this visit but cannot be saved.';
  }

  function save() {
    try { storage.setItem('rtvPreferencesV2', JSON.stringify(core.preferenceSnapshot(preferences, today))); }
    catch { storageWarning(); }
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function formatDate(value) {
    return core.parseDate(value).toLocaleDateString(undefined,
      { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  }

  function displayName(show) {
    return show.name.replace(/^(The\s+)?Real\s+Housewives\s+of\s+/i, 'RH of ');
  }

  function edition(show) {
    return [core.supportedMarkets(show).join(' / '), show.language].filter(Boolean).join(' / ');
  }

  function providerLabel(show) {
    const rule = show.streaming;
    return rule?.provider ? `${rule.provider} (${core.supportedMarkets(show).join(' / ')})` : 'Streaming provider unverified';
  }

  function metal(show) {
    const provider = (show.streaming?.provider || '').toLowerCase();
    if (provider.includes('netflix')) return 'gold-24';
    if (/max|discovery|youtube/.test(provider)) return 'gold-18';
    if (provider.includes('hulu')) return 'gold-14';
    if (provider.includes('hayu')) return 'white-gold';
    if (provider.includes('9now')) return 'platinum';
    if (provider.includes('stan')) return 'antique-silver';
    return 'sterling';
  }

  function sourceLink(url, text) {
    const node = element('a', '', text);
    node.href = /^https:\/\/[^ ]+$/.test(url || '') ? url : 'https://www.tvmaze.com';
    node.target = '_blank';
    node.rel = 'noopener';
    return node;
  }

  function episodeLabel(ep) {
    return `S${ep.season}${ep.number == null ? ' special/reunion' : 'E' + ep.number}: ${ep.name}`;
  }

  function removeButton(show, className) {
    const button = element('button', className, '\u00d7');
    button.type = 'button';
    button.title = `Remove ${show.name}`;
    button.setAttribute('aria-label', button.title);
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      if (!confirm(`Remove "${show.name}" from your shows?`)) return;
      core.removeSelection(preferences, show.id);
      save();
      render();
    });
    return button;
  }

  function showNote(show) {
    const soon = core.comingSoon(show, today);
    if (soon) return `Coming soon: ${formatDate(soon)} on ${providerLabel(show)}`;
    const episodes = core.streamingEpisodes(show);
    const upcoming = episodes.find(ep => ep.date >= today);
    const latest = [...episodes].reverse().find(ep => ep.date <= today);
    if (upcoming) return `Next listed streaming release: ${formatDate(upcoming.date)}`;
    if (latest) return `Latest listed streaming release: ${formatDate(latest.date)}. Next season not announced.`;
    return 'Streaming dates unverified; no broadcast dates shown on the calendar.';
  }

  function pouredFrame(tile, key) {
    let seed = 2166136261;
    for (const character of key) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619) >>> 0;
    const variant = seed % 13 === 0 ? 'rough' : seed % 6;
    const wear = seed % 17 === 0 ? 4 : (seed >>> 12) % 4;
    tile.style.setProperty('--metal-frame', `url("assets/cooled-metal-frame-${variant}.webp")`);
    tile.style.setProperty('--metal-face', `url("assets/cooled-metal-face-${wear}.webp")`);
    tile.style.setProperty('--metal-polish', `url("assets/cooled-metal-polish-${wear}.webp")`);
    tile.style.setProperty('--metal-glints', `url("assets/cooled-metal-glints-${wear}.webp")`);
    tile.style.setProperty('--metal-silhouette', `url("assets/cooled-metal-silhouette-${variant}.webp")`);
    tile.style.borderRadius = [0, 8, 16, 24].map(shift =>
      (17 + ((seed >>> shift) & 255) / 255 * 7).toFixed(1) + 'px').join(' ');
  }

  function castTitle(tag, className, text, key) {
    const title = element(tag, className);
    let seed = 2166136261;
    for (const character of key) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619) >>> 0;
    let word;
    for (const character of text) {
      if (/\s/.test(character)) { title.append(document.createTextNode(character)); word = null; continue; }
      if (!word) { word = element('span', 'cast-word'); title.append(word); }
      seed = Math.imul(seed ^ character.charCodeAt(0), 16777619) >>> 0;
      const letter = element('span', 'cast-letter', character);
      letter.style.setProperty('--letter-angle', ((seed & 255) / 255 * 22 - 11).toFixed(1) + 'deg');
      letter.style.setProperty('--letter-stroke', (.23 + ((seed >>> 8) & 255) / 255 * .15).toFixed(2) + 'px');
      letter.style.setProperty('--letter-polish', (65 + ((seed >>> 16) & 255) / 255 * 31).toFixed(1) + '%');
      letter.style.setProperty('--letter-hot-x', (20 + (seed % 61)) + '%');
      letter.style.setProperty('--letter-hot-y', (68 + ((seed >>> 8) % 19)) + '%');
      letter.style.setProperty('--letter-glint-phase', (seed % 360) + 'deg');
      letter.style.backgroundPosition = `0 0,${seed % 100}% ${(seed >>> 8) % 100}%,0 0`;
      word.append(letter);
    }
    return title;
  }

  function renderCard(show) {
    const details = element('details', 'show-card-wrapper');
    details.dataset.showId = show.id;
    details.dataset.metal = metal(show);
    pouredFrame(details, `${show.id}:show`);
    const summary = element('summary', 'show-info');
    summary.append(castTitle('h3', '', displayName(show), String(show.id)),
      element('div', 'show-meta', `${show.franchise || 'Added show'} / ${edition(show)}`),
      element('span', 'network-tag', providerLabel(show)), element('div', 'show-meta', showNote(show)));
    details.append(summary, removeButton(show, 'delete-btn'));
    const body = element('div', 'show-details');
    const episodes = core.streamingEpisodes(show);
    const previous = [...episodes].reverse().find(ep => ep.date <= today);
    const next = episodes.find(ep => ep.date > today);
    for (const [label, ep] of [['Latest stream', previous], ['Next stream', next]]) {
      if (ep) body.append(element('p', '', `${label}: ${formatDate(ep.date)} - ${episodeLabel(ep)}`));
    }
    if (show.streaming?.estimated) body.append(element('p', 'warning', 'Streaming date estimated from the provider policy; availability can change.'));
    body.append(sourceLink(show.url, 'Episode source (TVMaze)'), document.createTextNode(' / '),
      sourceLink(show.streaming?.source, 'Streaming policy source'));
    const cast = element('div', 'cast-row');
    body.append(cast);
    details.append(body);
    details.addEventListener('toggle', async () => {
      if (!details.open || details.dataset.castLoaded) return;
      details.dataset.castLoaded = 'true';
      cast.textContent = 'Loading cast...';
      try {
        const people = await fetchTvmaze(`/shows/${show.id}/cast`);
        cast.replaceChildren();
        people.slice(0, 20).forEach(({ person }) => {
          const link = sourceLink(person.url, person.name);
          link.className = 'cast-bubble';
          cast.append(link);
        });
        if (!people.length) cast.textContent = 'Cast not listed by TVMaze.';
      } catch { cast.textContent = 'Cast unavailable; reopen to retry.'; delete details.dataset.castLoaded; }
    });
    const glints = element('span', 'metal-microglints');
    glints.setAttribute('aria-hidden', 'true');
    details.append(glints);
    const shell = element('div', 'metal-shell');
    shell.append(details);
    return shell;
  }

  function renderSlot(show, ep) {
    const slot = element('details', 'day-slot');
    slot.dataset.showId = show.id;
    slot.dataset.metal = metal(show);
    slot.dataset.streamingDate = ep.date;
    pouredFrame(slot, `${show.id}:${ep.id}`);
    const summary = element('summary');
    const currentWeek = core.addDays(today, -core.parseDate(today).getUTCDay());
    const currentRelease = ep.context === 'This week' && ep.date >= currentWeek &&
      ep.date <= core.addDays(currentWeek, 6);
    const context = ep.context === 'This week' ? (ep.date < currentWeek ? 'Past release' : 'Upcoming release') : ep.context;
    summary.append(element('span', 'time', currentRelease ? '' : `${context} - ${formatDate(ep.date)}`),
      castTitle('span', 'title', displayName(show), `${show.id}:${ep.id}`),
      element('span', 'net', providerLabel(show)), element('span', 'episode', ep.batchLabel || episodeLabel(ep)));
    if (show.streaming.estimated) summary.append(element('span', 'season-note', 'Estimated streaming date'));
    const recap = element('div', 'recap-box');
    recap.append(sourceLink(show.streaming.source, 'Streaming source'), document.createTextNode(' / '),
      sourceLink(show.url, 'Episode details'));
    slot.append(summary, recap, removeButton(show, 'slot-delete'));
    const glints = element('span', 'metal-microglints');
    glints.setAttribute('aria-hidden', 'true');
    slot.append(glints);
    const shell = element('div', 'metal-shell slot-shell');
    shell.append(slot);
    return shell;
  }

  function render() {
    const selected = core.selectedShows(catalog, preferences, today)
      .sort((a, b) => displayName(a).localeCompare(displayName(b)) || edition(a).localeCompare(edition(b)));
    $('show-count').textContent = `(${selected.length})`;
    const franchiseFilter = $('show-filter').value;
    const visible = selected.filter(show => (!providerFilter || show.streaming?.provider === providerFilter) &&
      (!franchiseFilter || show.franchise === franchiseFilter));
    if (!$('tab-shows').hidden && !sameShows(renderedShows, visible)) {
      $('shows-grid').replaceChildren(...visible.map(renderCard));
      if (!visible.length) $('shows-grid').append(element('p', 'hint', 'No selected shows match. Find a show to add or restore defaults.'));
      renderedShows = visible;
    }
    $('week-label').textContent = `${formatDate(weekStart)} - ${formatDate(core.addDays(weekStart, 6))}`;
    if (!$('tab-schedule').hidden &&
        (renderedWeekStart !== weekStart || !sameShows(renderedCalendarShows, visible))) {
      const days = dayNames.map((name, index) => {
        const date = core.addDays(weekStart, index);
        const day = element('div', 'day' + (date === today ? ' today' : ''));
        day.append(element('div', 'day-name', `${name} ${date.slice(5).replace('-', '/')}`));
        return day;
      });
      visible.forEach(show => {
        const batches = new Map();
        core.calendarEntries(show, weekStart, today).forEach(ep => {
          const key = `${ep.date}-${ep.season}`;
          if (!batches.has(key)) batches.set(key, []);
          batches.get(key).push(ep);
        });
        batches.forEach(episodes => {
          const ep = { ...episodes[0] };
          if (episodes.length > 1) ep.batchLabel = `S${ep.season}: ${episodes.length} episodes streaming`;
          days[core.parseDate(ep.date).getUTCDay()].append(renderSlot(show, ep));
        });
      });
      days.forEach(day => {
        if (!day.querySelector('.day-slot')) day.append(element('div', 'empty-day', '\u2014'));
      });
      $('week-grid').replaceChildren(...days);
      renderedCalendarShows = visible;
      renderedWeekStart = weekStart;
    }
    const providers = [...new Set(selected.map(show => show.streaming?.provider).filter(Boolean))].sort();
    if (providerFilter && !providers.includes(providerFilter)) {
      providerFilter = '';
      render();
      return;
    }
    $('provider-filters').replaceChildren(...['', ...providers].map(provider => {
      const button = element('button', 'badge' + (provider === providerFilter ? ' active' : ''), provider || 'All providers');
      button.dataset.metal = metal({ streaming: { provider } });
      button.title = provider ? {
        'gold-24': '24-karat gold inspired', 'gold-18': '18-karat antique gold inspired',
        'gold-14': '14-karat champagne gold inspired', 'white-gold': 'White gold inspired',
        platinum: 'Platinum inspired', 'antique-silver': 'Antique silver inspired', sterling: 'Sterling silver inspired'
      }[button.dataset.metal] : 'Show all providers';
      button.setAttribute('aria-pressed', String(provider === providerFilter));
      button.addEventListener('click', () => { providerFilter = provider; render(); });
      return button;
    }));
    window.SceneLighting.refreshReflections();
  }

  async function fetchTvmaze(path) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetch('https://api.tvmaze.com' + path, { signal: AbortSignal.timeout(15000) });
      if (response.status === 429 && !attempt) {
        await new Promise(resolve => setTimeout(resolve, 3000));
        continue;
      }
      if (!response.ok) throw new Error(`TVMaze HTTP ${response.status}`);
      return response.json();
    }
  }

  function streamingRule(show) {
    const network = show.network, web = show.webChannel;
    const country = network?.country?.code || web?.country?.code;
    const name = (web?.name || network?.name || '').toLowerCase();
    if (name.includes('netflix')) return { provider: 'Netflix', market: 'Global', delayDays: 0, source: 'https://www.netflix.com/' };
    if (name.includes('peacock')) return { provider: 'Peacock', market: 'US', delayDays: 0, source: 'https://www.peacocktv.com/' };
    if (country === 'US' && ['bravo', 'nbc', 'usa network'].includes(name)) {
      return { provider: 'Peacock', market: 'US', delayDays: 1, source: 'https://www.peacocktv.com/blog/stream-bravo-shows-on-peacock' };
    }
    if (country === 'US' && network?.name?.toLowerCase() === 'tlc') return {
      provider: 'HBO Max / discovery+', market: 'US', delayDays: 1, estimated: true, source: 'https://www.hbomax.com/shows/90-day-fiance'
    };
    if (country === 'AU' && ['nine network', 'channel 9', '9now'].includes(name)) {
      return { provider: '9Now', market: 'AU', delayDays: 0, source: 'https://www.9now.com.au/married-at-first-sight' };
    }
    if (web && !network) return { provider: web.name, market: country || 'International', delayDays: 0, source: show.url };
    return { provider: null, market: country || 'Unknown', delayDays: null, source: show.url };
  }

  async function hydrate(show) {
    const [info, episodes] = await Promise.all([
      fetchTvmaze(`/shows/${show.id}`), fetchTvmaze(`/shows/${show.id}/episodes?specials=1`)
    ]);
    return { id: info.id, name: info.name, country: info.network?.country?.code || info.webChannel?.country?.code,
      language: info.language, status: info.status, url: info.url, streaming: streamingRule(info), episodes };
  }

  async function addShow(show, button) {
    button.disabled = true;
    try {
      const entry = catalog.find(item => String(item.id) === String(show.id)) || await hydrate(show);
      if (!core.hasSupportedMarket(entry)) {
        $('search-status').textContent = 'No streaming availability is recorded for this edition in the US, UK, or Australia.';
        return;
      }
      if (!core.isRecent(entry, today)) {
        $('search-status').textContent = 'This show has no release within the past 26 months or announced future release.';
        return;
      }
      core.addSelection(preferences, entry, catalog);
      save();
      render();
      button.textContent = 'Added';
      $('search-status').textContent = `${entry.name} added to your saved list.`;
    } catch (error) {
      $('search-status').textContent = `Could not add this show: ${error.message}. Try again.`;
    } finally { button.disabled = false; }
  }

  let searchGeneration = 0;
  $('add-show-form').addEventListener('submit', async event => {
    event.preventDefault();
    const query = $('addShowInput').value.trim();
    if (!query) return;
    const generation = ++searchGeneration;
    $('addShowBtn').disabled = true;
    $('search-status').textContent = 'Finding matching editions...';
    $('search-results').replaceChildren();
    try {
      const matches = new Map(catalog.filter(show => core.hasSupportedMarket(show) &&
        show.name.toLowerCase().includes(query.toLowerCase()))
        .map(show => [show.id, show]));
      let searchFailed = false;
      try {
        (await fetchTvmaze('/search/shows?q=' + encodeURIComponent(query))).forEach(({ show }) => {
          if (!matches.has(show.id)) matches.set(show.id, show);
        });
      } catch { searchFailed = true; }
      if (generation !== searchGeneration) return;
      const selectedIds = new Set(core.selectedShows(catalog, preferences, today).map(show => String(show.id)));
      const results = [...matches.values()].filter(show => !selectedIds.has(String(show.id)) &&
        core.hasSupportedMarket(show.streaming ? show : { streaming: streamingRule(show) }));
      results.forEach(show => {
        const button = element('button', 'search-result', show.name);
        button.dataset.showId = show.id;
        button.append(element('small', '', edition(show.streaming ? show :
          { ...show, streaming: streamingRule(show) })));
        button.addEventListener('click', () => addShow(show, button));
        $('search-results').append(button);
      });
      $('search-status').textContent = results.length ? 'Choose the edition to add.' :
        searchFailed ? 'Online search unavailable. No unselected local matches; try again.' :
          'No unselected matches with recorded US, UK, or Australian streaming availability. Try a fuller title or a different spelling.';
    } finally { if (generation === searchGeneration) $('addShowBtn').disabled = false; }
  });

  document.querySelectorAll('.tab-btn').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(tab => {
        const active = tab === button;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
        $('tab-' + tab.dataset.tab).hidden = !active;
      });
      render();
    });
  });
  $('previous-week').addEventListener('click', () => { weekStart = core.addDays(weekStart, -7); render(); });
  $('next-week').addEventListener('click', () => { weekStart = core.addDays(weekStart, 7); render(); });
  $('current-week').addEventListener('click', () => { weekStart = core.addDays(today, -core.parseDate(today).getUTCDay()); render(); });
  $('show-filter').addEventListener('change', render);
  $('reset-shows').addEventListener('click', () => {
    if (!confirm('Restore all default franchise shows and clear your custom selections?')) return;
    preferences = { version: 2, removed: [], added: [] };
    providerFilter = '';
    $('show-filter').value = '';
    save();
    render();
  });

  function sweepSceneLight() {
    window.SceneLighting.step();
  }

  document.addEventListener('click', event => {
    if (event.target.closest('.tab-btn, .week-controls button, .badge')) sweepSceneLight();
  });
  $('show-filter').addEventListener('change', sweepSceneLight);

  async function initialize() {
    try {
      const response = await fetch('catalog.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
      const payload = await response.json();
      if (!Array.isArray(payload.shows) || !payload.shows.length) throw new Error('Catalog is empty');
      catalog = payload.shows;
      [...new Set(catalog.map(show => show.franchise))].sort().forEach(name => {
        const option = element('option', '', name);
        option.value = name;
        $('show-filter').append(option);
      });
      render();
      const age = (Date.now() - new Date(payload.updatedAt).getTime()) / 86400000;
      const snapshotStatus = `Episodes refreshed ${new Date(payload.updatedAt).toLocaleString()}. ${catalog.length} franchise editions indexed; new editions checked monthly.` +
        (age > 2 ? ' Catalog is older than two days; upcoming announcements may be missing.' : '');
      $('refresh-status').textContent = snapshotStatus;
      sweepSceneLight();
      // Resolve old custom IDs once, preserving the user's earlier additions.
      let failed = 0;
      for (const saved of [...preferences.added]) {
        const removedBefore = new Set(preferences.removed);
        try {
          let show = saved;
          if (!/^\d+$/.test(String(saved.id))) {
            const query = saved.name.replace(/^RH of /, 'The Real Housewives of ');
            const matches = await fetchTvmaze('/search/shows?q=' + encodeURIComponent(query));
            show = matches.find(({ show }) => show.name.toLowerCase() === query.toLowerCase())?.show;
            if (!show) throw new Error('Legacy show needs an exact match');
          }
          const entry = catalog.find(item => String(item.id) === String(show.id)) || await hydrate(show);
          // Removal while the request is in flight must not resurrect a show.
          core.restoreSelection(preferences, saved.id, entry, catalog, removedBefore);
        } catch { failed++; }
      }
      save();
      render();
      $('refresh-status').textContent = snapshotStatus +
        (failed ? ` ${failed} saved addition(s) could not be refreshed; find the exact edition to retry.` : '');
    } catch (error) {
      $('refresh-status').textContent = `Schedule unavailable: ${error.message}. Reload to retry. Your saved selections have not been changed.`;
      $('refresh-status').classList.add('warning');
    }
  }
  initialize();
})();
