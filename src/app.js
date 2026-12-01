const chatContainer = document.getElementById('chat-container');
const channelForm = document.getElementById('channel-form');
const channelInput = document.getElementById('channel-input');
const statusDot = document.getElementById('status-dot');
const msgRateEl = document.getElementById('msg-rate');
const toggleCmdsBtn = document.getElementById('toggle-cmds');
const settingsToggleBtn = document.getElementById('settings-toggle');
const fullscreenToggleBtn = document.getElementById('fullscreen-toggle');
const settingsPanel = document.getElementById('settings-panel');
const pauseBanner = document.getElementById('pause-banner');
const vcBackdrop = document.getElementById('viewer-card-backdrop');

let ws = null;
let isPaused = false;
let isZenFullscreen = false;
let emoteMap = new Map();
let badgeMap = new Map();
let userHistoryMap = new Map();
let messageTimestamps = [];
const MAX_MESSAGES = 250;

const CHEERMOTE_PREFIXES = new Set([
  'cheer', 'biblethump', 'cheerwhal', 'corgo', 'scoops', 'uni', 'showlove',
  'party', 'seemsgood', 'pride', 'kappa', 'frankerz', 'heyguys', 'dansgame',
  'elegiggle', 'trihard', 'kreygasm', '4head', 'swiftrage', 'notlikethis',
  'failfish', 'vohiyo', 'pjsalt', 'mrdestructoid', 'bday', 'ripcheer',
  'shamrock', 'bitboss', 'streamlabs', 'muxy', 'holidaycheer', 'goal',
  'anon', 'charity', 'heart', 'pogchamp'
]);

function makeUrl(parts) {
  return ['https:', '', ...parts].join('/');
}

async function openInBrowser(url) {
  try {
    if (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke) {
      await window.__TAURI__.core.invoke('open_url', { url: url });
    } else {
      window.open(url, '_blank', 'noopener');
    }
  } catch (err) {
    console.error('Failed to open URL:', err);
  }
}

const defaultSettings = {
  channel: '',
  fontSize: 20,
  hideCommands: true,
  theme: 'theme-oled',
  fontFamily: 'font-sans',
  fontWeight: '500',
  emoteScale: '1.5',
  badges: 'icons',
  spacing: '10px',
  keywords: '',
  timestamps: true,
  alternating: true,
  replies: true,
  events: true,
  compact: false,
  hoverPause: false,
  badgeVersion: 6
};

const savedRaw = JSON.parse(localStorage.getItem('chatMonitorSettings') || '{}');
if (savedRaw.badgeVersion !== 6) {
  savedRaw.badges = 'icons';
  savedRaw.badgeVersion = 6;
}
let settings = { ...defaultSettings, ...savedRaw };

async function getJson(url) {
  if (window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke) {
    const raw = await window.__TAURI__.core.invoke('fetch_json', { url: url });
    return JSON.parse(raw);
  }
  const res = await fetch(url);
  return await res.json();
}
async function setZenFullscreen(enable) {
  isZenFullscreen = enable;
  document.body.classList.toggle('zen-fullscreen', enable);
  fullscreenToggleBtn.classList.toggle('active', enable);

  try {
    if (window.__TAURI__ && window.__TAURI__.window) {
      const appWindow = window.__TAURI__.window.getCurrentWindow();
      await appWindow.setFullscreen(enable);
    } else if (enable && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    } else if (!enable && document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch (err) {
    console.error('Fullscreen toggle failed:', err);
  }
}

fullscreenToggleBtn.onclick = () => setZenFullscreen(!isZenFullscreen);
document.getElementById('vc-close').onclick = () => vcBackdrop.classList.add('hidden');
vcBackdrop.onclick = (e) => {
  if (e.target === vcBackdrop) vcBackdrop.classList.add('hidden');
};

window.addEventListener('keydown', (e) => {
  if (e.key === 'F11') {
    e.preventDefault();
    setZenFullscreen(!isZenFullscreen);
  } else if (e.key === 'Escape') {
    if (!vcBackdrop.classList.contains('hidden')) {
      vcBackdrop.classList.add('hidden');
    } else if (isZenFullscreen) {
      setZenFullscreen(false);
    }
  }
});

function saveAndApplySettings() {
  localStorage.setItem('chatMonitorSettings', JSON.stringify(settings));
  const root = document.documentElement;

  root.style.setProperty('--chat-font-size', settings.fontSize + 'px');
  root.style.setProperty('--chat-font-weight', settings.fontWeight);
  root.style.setProperty('--emote-scale', settings.emoteScale);
  root.style.setProperty('--row-padding', settings.spacing);

  document.getElementById('font-label').textContent = settings.fontSize + 'px';
  toggleCmdsBtn.textContent = settings.hideCommands ? '!Cmds: Off' : '!Cmds: On';
  toggleCmdsBtn.classList.toggle('active', settings.hideCommands);

  document.body.className = [
    settings.theme,
    settings.fontFamily,
    'badges-' + settings.badges,
    settings.timestamps ? '' : 'hide-timestamps',
    settings.alternating ? 'alt-rows' : '',
    settings.compact ? 'compact-header' : '',
    isZenFullscreen ? 'zen-fullscreen' : ''
  ].filter(Boolean).join(' ');
}

function initSettingsUI() {
  channelInput.value = settings.channel;
  document.getElementById('opt-theme').value = settings.theme;
  document.getElementById('opt-font').value = settings.fontFamily;
  document.getElementById('opt-weight').value = settings.fontWeight;
  document.getElementById('opt-emote-scale').value = settings.emoteScale;
  document.getElementById('opt-badges').value = settings.badges;
  document.getElementById('opt-spacing').value = settings.spacing;
  document.getElementById('opt-keywords').value = settings.keywords;
  document.getElementById('opt-timestamps').checked = settings.timestamps;
  document.getElementById('opt-alternating').checked = settings.alternating;
  document.getElementById('opt-replies').checked = settings.replies;
  document.getElementById('opt-events').checked = settings.events;
  document.getElementById('opt-compact').checked = settings.compact;
  document.getElementById('opt-hover-pause').checked = settings.hoverPause;

  settingsToggleBtn.onclick = () => {
    settingsPanel.classList.toggle('hidden');
    settingsToggleBtn.classList.toggle('active');
  };

  document.getElementById('font-up').onclick = () => {
    settings.fontSize = Math.min(42, settings.fontSize + 2);
    saveAndApplySettings();
  };
  document.getElementById('font-down').onclick = () => {
    settings.fontSize = Math.max(14, settings.fontSize - 2);
    saveAndApplySettings();
  };
  toggleCmdsBtn.onclick = () => {
    settings.hideCommands = !settings.hideCommands;
    saveAndApplySettings();
  };

  const bindSelect = (id, key) => {
    document.getElementById(id).onchange = (e) => {
      settings[key] = e.target.value;
      saveAndApplySettings();
    };
  };
  bindSelect('opt-theme', 'theme');
  bindSelect('opt-font', 'fontFamily');
  bindSelect('opt-weight', 'fontWeight');
  bindSelect('opt-emote-scale', 'emoteScale');
  bindSelect('opt-badges', 'badges');
  bindSelect('opt-spacing', 'spacing');

  document.getElementById('opt-keywords').oninput = (e) => {
    settings.keywords = e.target.value;
    saveAndApplySettings();
  };
  document.getElementById('opt-timestamps').onchange = (e) => {
    settings.timestamps = e.target.checked;
    saveAndApplySettings();
  };
  document.getElementById('opt-alternating').onchange = (e) => {
    settings.alternating = e.target.checked;
    saveAndApplySettings();
  };
  document.getElementById('opt-replies').onchange = (e) => {
    settings.replies = e.target.checked;
    saveAndApplySettings();
  };
  document.getElementById('opt-events').onchange = (e) => {
    settings.events = e.target.checked;
    saveAndApplySettings();
  };
  document.getElementById('opt-compact').onchange = (e) => {
    settings.compact = e.target.checked;
    saveAndApplySettings();
  };
  document.getElementById('opt-hover-pause').onchange = (e) => {
    settings.hoverPause = e.target.checked;
    if (!settings.hoverPause) setPaused(false);
    saveAndApplySettings();
  };

  saveAndApplySettings();
}
chatContainer.addEventListener('mouseenter', () => {
  if (settings.hoverPause) setPaused(true);
});
chatContainer.addEventListener('mouseleave', () => {
  if (settings.hoverPause) setPaused(false);
});
chatContainer.addEventListener('scroll', () => {
  const isAtBottom = chatContainer.scrollHeight - chatContainer.scrollTop - chatContainer.clientHeight < 40;
  if (!isAtBottom) setPaused(true);
  else if (!settings.hoverPause) setPaused(false);
});
pauseBanner.onclick = () => {
  chatContainer.scrollTop = chatContainer.scrollHeight;
  setPaused(false);
};

function setPaused(paused) {
  isPaused = paused;
  pauseBanner.classList.toggle('hidden', !paused);
  if (!paused) chatContainer.scrollTop = chatContainer.scrollHeight;
}

setInterval(() => {
  const now = Date.now();
  messageTimestamps = messageTimestamps.filter(t => now - t < 60000);
  msgRateEl.textContent = messageTimestamps.length + ' msg/m';
}, 2000);

channelForm.onsubmit = (e) => {
  e.preventDefault();
  const target = channelInput.value.trim().toLowerCase().replace(/^#/, '');
  if (target) connectToChannel(target);
};

async function connectToChannel(channel) {
  settings.channel = channel;
  saveAndApplySettings();
  chatContainer.innerHTML = '';
  emoteMap.clear();
  badgeMap.clear();
  userHistoryMap.clear();
  setStatus('connecting');
  addSystemMessage('Connecting to #' + channel + ' and loading badges + 7TV / BTTV / FFZ emotes...');

  await Promise.allSettled([
    loadTwitchBadges(channel),
    loadThirdPartyEmotes(channel)
  ]);

  if (ws) {
    ws.onclose = null;
    ws.close();
  }

  ws = new WebSocket(['wss:', '', 'irc-ws.chat.twitch.tv:443'].join('/'));

  ws.onopen = () => {
    ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
    ws.send('PASS SCHMOOPIIE');
    ws.send('NICK justinfan' + Math.floor(10000 + Math.random() * 89999));
    ws.send('JOIN #' + channel);
    setStatus('online');
    addSystemMessage('Connected to #' + channel + ' (' + badgeMap.size + ' badges & ' + emoteMap.size + ' third-party emotes loaded).');
  };

  ws.onmessage = (event) => {
    const lines = event.data.split('\r\n');
    for (const line of lines) {
      if (!line) continue;
      if (line.startsWith('PING')) {
        ws.send('PONG :tmi.twitch.tv');
        continue;
      }
      if (line.includes('PRIVMSG')) {
        parseAndRenderMessage(line);
      } else if (line.includes('USERNOTICE')) {
        parseAndRenderUserNotice(line);
      }
    }
  };

  ws.onclose = () => {
    setStatus('offline');
    addSystemMessage('Disconnected. Reconnecting in 3s...');
    setTimeout(() => {
      if (settings.channel === channel) connectToChannel(channel);
    }, 3000);
  };
}

function setStatus(state) {
  statusDot.className = 'dot ' + state;
  statusDot.title = state.toUpperCase();
}

function parseIrcTags(raw) {
  const tagPart = raw.startsWith('@') ? raw.slice(1, raw.indexOf(' ')) : '';
  const tags = {};
  tagPart.split(';').forEach(pair => {
    const eqIdx = pair.indexOf('=');
    if (eqIdx > -1) {
      tags[pair.slice(0, eqIdx)] = pair.slice(eqIdx + 1);
    }
  });
  return tags;
}

function unescapeIrcTag(val) {
  if (!val) return '';
  return val
    .replace(/\\s/g, ' ')
    .replace(/\\:/g, ';')
    .replace(/\\\\/g, '\\')
    .replace(/\\r/g, '')
    .replace(/\\n/g, ' ');
}

async function loadTwitchBadges(channelName) {
  const parseBadgeSets = (sets) => {
    if (!Array.isArray(sets)) return;
    for (const set of sets) {
      const setId = set.set_id || set.setID;
      const versions = set.versions || [];
      for (const v of versions) {
        const url = v.image_url_2x || v.image_url_4x || v.image_url_1x || v.imageURL;
        if (setId && v.id && url) {
          badgeMap.set(setId + '/' + v.id, { url: url, title: v.title || setId });
        }
      }
    }
  };

  const globalBadgesUrl = makeUrl(['api.ivr.fi', 'v2', 'twitch', 'badges', 'global']);
  const channelBadgesUrl = makeUrl(['api.ivr.fi', 'v2', 'twitch', 'badges', 'channel']) + '?login=' + encodeURIComponent(channelName);

  await Promise.allSettled([
    getJson(globalBadgesUrl).then(parseBadgeSets),
    getJson(channelBadgesUrl).then(parseBadgeSets)
  ]);
}
async function loadThirdPartyEmotes(channelName) {
  const sevenTvGlobal = makeUrl(['7tv.io', 'v3', 'emote-sets', 'global']);
  const bttvGlobal = makeUrl(['api.betterttv.net', '3', 'cached', 'emotes', 'global']);
  const ffzGlobal = makeUrl(['://frankerfacez.com', 'v1', 'set', 'global']);

  await Promise.allSettled([
    getJson(sevenTvGlobal).then(data => {
      if (data && Array.isArray(data.emotes)) {
        data.emotes.forEach(e => emoteMap.set(e.name, makeUrl(['cdn.7tv.app', 'emote', e.id, '2x.webp'])));
      }
    }),
    getJson(bttvGlobal).then(list => {
      if (Array.isArray(list)) {
        list.forEach(e => emoteMap.set(e.code, makeUrl(['cdn.betterttv.net', 'emote', e.id, '2x'])));
      }
    }),
    getJson(ffzGlobal).then(data => {
      Object.values((data && data.sets) || {}).forEach(set => {
        if (set && Array.isArray(set.emoticons)) {
          set.emoticons.forEach(e => {
            let u = e.urls['2'] || e.urls['1'];
            if (u && u.startsWith('//')) u = 'https:' + u;
            if (u) emoteMap.set(e.name, u);
          });
        }
      });
    })
  ]);

  try {
    const userUrl = makeUrl(['api.ivr.fi', 'v2', 'twitch', 'user']) + '?login=' + encodeURIComponent(channelName);
    const userData = await getJson(userUrl);
    const userObj = Array.isArray(userData) ? userData.at(0) : userData;
    const twitchId = userObj && userObj.id;
    if (!twitchId) return;

    const sevenTvChan = makeUrl(['7tv.io', 'v3', 'users', 'twitch', twitchId]);
    const bttvChan = makeUrl(['api.betterttv.net', '3', 'cached', 'users', 'twitch', twitchId]);
    const ffzChan = makeUrl(['://frankerfacez.com', 'v1', 'room', 'id', twitchId]);

    await Promise.allSettled([
      getJson(sevenTvChan).then(data => {
        if (data && data.emote_set && Array.isArray(data.emote_set.emotes)) {
          data.emote_set.emotes.forEach(e => emoteMap.set(e.name, makeUrl(['cdn.7tv.app', 'emote', e.id, '2x.webp'])));
        }
      }),
      getJson(bttvChan).then(data => {
        const allBttv = [...((data && data.channelEmotes) || []), ...((data && data.sharedEmotes) || [])];
        allBttv.forEach(e => emoteMap.set(e.code, makeUrl(['cdn.betterttv.net', 'emote', e.id, '2x'])));
      }),
      getJson(ffzChan).then(data => {
        Object.values((data && data.sets) || {}).forEach(set => {
          if (set && Array.isArray(set.emoticons)) {
            set.emoticons.forEach(e => {
              let u = e.urls['2'] || e.urls['1'];
              if (u && u.startsWith('//')) u = 'https:' + u;
              if (u) emoteMap.set(e.name, u);
            });
          }
        });
      })
    ]);
  } catch (err) {
    console.warn('Could not load channel-specific emotes:', err);
  }
}

function parseSubMonthsFromBadgeInfo(badgeInfoTag) {
  if (!badgeInfoTag) return 0;
  const parts = badgeInfoTag.split(',');
  for (const p of parts) {
    if (p.startsWith('subscriber/')) {
      return parseInt(p.slice(11), 10) || 0;
    }
  }
  return 0;
}

async function openViewerCard(loginName) {
  const history = userHistoryMap.get(loginName) || {
    displayName: loginName,
    color: '#9147ff',
    badgesTag: '',
    subMonths: 0,
    messages: []
  };

  const nameEl = document.getElementById('vc-name');
  const createdEl = document.getElementById('vc-created');
  const followEl = document.getElementById('vc-follow');
  const avatarEl = document.getElementById('vc-avatar');
  const bannerEl = document.getElementById('vc-banner');
  const badgesEl = document.getElementById('vc-badges');
  const msgsEl = document.getElementById('vc-messages');
  const countEl = document.getElementById('vc-msg-count');

  nameEl.textContent = history.displayName;
  nameEl.style.color = history.color;
  createdEl.textContent = 'Loading account details...';
  followEl.style.color = '#bf94ff';
  followEl.style.fontWeight = '700';
  followEl.textContent = history.subMonths > 0
    ? '⭐ Subscribed for ' + history.subMonths + (history.subMonths === 1 ? ' Month' : ' Months')
    : '';
  avatarEl.src = '';
  bannerEl.style.backgroundImage = '';
  badgesEl.innerHTML = '';

  if (history.badgesTag) {
    history.badgesTag.split(',').forEach(entry => {
      const info = badgeMap.get(entry);
      if (info) {
        const img = document.createElement('img');
        img.referrerPolicy = 'no-referrer';
        img.src = info.url;
        img.title = info.title;
        badgesEl.appendChild(img);
      }
    });
  }

  countEl.textContent = 'Session Messages (' + history.messages.length + ')';
  msgsEl.innerHTML = '';
  history.messages.slice(-25).forEach(m => {
    const div = document.createElement('div');
    div.className = 'vc-msg-row';
    const tSpan = document.createElement('span');
    tSpan.className = 'vc-msg-time';
    tSpan.textContent = m.time;
    div.appendChild(tSpan);

    // Make links clickable inside Session Messages too
    const words = m.text.split(/(\s+)/);
    for (const w of words) {
      if (w.startsWith('http://') || w.startsWith('https://')) {
        const a = document.createElement('a');
        a.href = w;
        a.textContent = w;
        a.className = 'chat-link';
        a.onclick = (e) => {
          e.preventDefault();
          openInBrowser(w);
        };
        div.appendChild(a);
      } else {
        div.appendChild(document.createTextNode(w));
      }
    }
    msgsEl.appendChild(div);
  });

  document.getElementById('vc-open-channel').onclick = () => {
    openInBrowser(makeUrl(['www.twitch.tv', loginName]));
  };
  document.getElementById('vc-open-popout').onclick = () => {
    openInBrowser(makeUrl(['www.twitch.tv', 'popout', settings.channel, 'viewercard', loginName]));
  };

  vcBackdrop.classList.remove('hidden');

  try {
    const userUrl = makeUrl(['api.ivr.fi', 'v2', 'twitch', 'user']) + '?login=' + encodeURIComponent(loginName);
    const userData = await getJson(userUrl);
    const u = Array.isArray(userData) ? userData.at(0) : userData;
    if (u) {
      if (u.logo) avatarEl.src = u.logo;
      if (u.banner) bannerEl.style.backgroundImage = 'url("' + u.banner + '")';
      if (u.createdAt) {
        const d = new Date(u.createdAt).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' });
        createdEl.textContent = 'Account Created ' + d;
      }
    }
    const subUrl = makeUrl(['api.ivr.fi', 'v2', 'twitch', 'subage', encodeURIComponent(loginName), encodeURIComponent(settings.channel)]);
    const subData = await getJson(subUrl);
    if (subData) {
      const cumMonths = subData.cumulative && subData.cumulative.months;
      const tier = subData.meta && subData.meta.tier;
      const subType = subData.meta && subData.meta.type;
      const months = cumMonths || history.subMonths;
      if (months && months > 0) {
        const tierLabel = tier ? 'Tier ' + tier + ' • ' : '';
        const giftLabel = subType === 'gift' ? ' (Gifted)' : (subType === 'prime' ? ' (Prime)' : '');
        followEl.textContent = '⭐ ' + tierLabel + 'Subbed for ' + months + (months === 1 ? ' Month' : ' Months') + giftLabel;
      } else if (subData.followedAt) {
        const fd = new Date(subData.followedAt).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
        followEl.style.color = '#adadb8';
        followEl.style.fontWeight = '500';
        followEl.textContent = 'Following #' + settings.channel + ' since ' + fd;
      }
    }
  } catch (err) {
    createdEl.textContent = 'Could not fetch profile metadata';
  }
}
function parseAndRenderUserNotice(raw) {
  if (!settings.events) return;
  const tags = parseIrcTags(raw);
  const msgId = tags['msg-id'] || '';
  const systemMsg = unescapeIrcTag(tags['system-msg']);
  if (!systemMsg) return;

  const noticeIdx = raw.indexOf('USERNOTICE ');
  const colonIdx = noticeIdx > -1 ? raw.indexOf(' :', noticeIdx) : -1;
  const userText = colonIdx > -1 ? raw.slice(colonIdx + 2).trim() : '';

  const row = document.createElement('div');
  row.className = 'chat-line';

  if (msgId === 'raid') {
    row.classList.add('event-raid');
  } else if (msgId === 'subgift' || msgId === 'submysterygift' || msgId === 'giftpaidupgrade') {
    row.classList.add('event-gift');
  } else {
    row.classList.add('event-sub');
  }

  const header = document.createElement('div');
  header.className = 'event-header';

  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const timeSpan = document.createElement('span');
  timeSpan.className = 'timestamp';
  timeSpan.textContent = time;
  header.appendChild(timeSpan);

  const icon = msgId === 'raid' ? '🚀 ' : (msgId.includes('gift') ? '🎁 ' : '⭐ ');
  header.appendChild(document.createTextNode(icon + systemMsg));
  row.appendChild(header);

  if (userText) {
    const body = document.createElement('div');
    body.className = 'event-subtext message-text';
    body.appendChild(buildMessageFragment(userText, tags['emotes'], 0, false));
    row.appendChild(body);
  }

  chatContainer.appendChild(row);
  while (chatContainer.children.length > MAX_MESSAGES) {
    chatContainer.removeChild(chatContainer.firstChild);
  }
  if (!isPaused) chatContainer.scrollTop = chatContainer.scrollHeight;
}

function parseAndRenderMessage(raw) {
  const tags = parseIrcTags(raw);

  const privIdx = raw.indexOf('PRIVMSG ');
  if (privIdx === -1) return;
  const colonIdx = raw.indexOf(' :', privIdx);
  if (colonIdx === -1) return;
  let text = raw.slice(colonIdx + 2);

  let isAction = false;
  if (text.startsWith('\u0001ACTION ')) {
    isAction = true;
    text = text.slice(8).replace(/\u0001$/, '');
  }

  if (settings.hideCommands && text.trim().startsWith('!')) return;

  messageTimestamps.push(Date.now());

  const displayName = tags['display-name'] || 'Chatter';
  const loginMatch = raw.match(/:([a-zA-Z0-9_]+)!/);
  const loginName = (loginMatch && loginMatch.at(1)) || displayName.toLowerCase();
  const safeColor = ensureReadableColor(tags['color'] || '#9147ff');
  const badgesTag = tags['badges'] || '';
  const subMonths = parseSubMonthsFromBadgeInfo(tags['badge-info']);
  const bitsAmount = parseInt(tags['bits'] || '0', 10);
  const lowerText = text.toLowerCase();
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const existingUser = userHistoryMap.get(loginName) || {
    displayName: displayName,
    color: safeColor,
    badgesTag: badgesTag,
    subMonths: subMonths,
    messages: []
  };
  existingUser.displayName = displayName;
  existingUser.color = safeColor;
  if (badgesTag) existingUser.badgesTag = badgesTag;
  if (subMonths > 0) existingUser.subMonths = subMonths;
  existingUser.messages.push({ time: time, text: text });
  if (existingUser.messages.length > 50) existingUser.messages.shift();
  userHistoryMap.set(loginName, existingUser);

  const isFirstMsg = tags['first-msg'] === '1';
  const isMod = badgesTag.includes('moderator/');
  const isBroadcaster = badgesTag.includes('broadcaster/');
  const isVip = badgesTag.includes('vip/');
  const isSub = badgesTag.includes('subscriber/') || badgesTag.includes('founder/');
  const isMention = lowerText.includes('@' + settings.channel);

  const keywordList = settings.keywords
    .split(',')
    .map(k => k.trim().toLowerCase())
    .filter(Boolean);
  const isKeywordMatch = keywordList.some(kw => lowerText.includes(kw));

  const row = document.createElement('div');
  row.className = 'chat-line';
  if (bitsAmount > 0 && settings.events) row.classList.add('bits-msg');
  else if (isFirstMsg) row.classList.add('first-msg');
  else if (isMention) row.classList.add('mention-msg');
  else if (isKeywordMatch) row.classList.add('keyword-msg');
  else if (isMod || isBroadcaster) row.classList.add('mod-msg');

  const replyParentUser = unescapeIrcTag(tags['reply-parent-display-name']);
  const replyParentBody = unescapeIrcTag(tags['reply-parent-msg-body']);
  if (settings.replies && replyParentUser && replyParentBody) {
    const replyDiv = document.createElement('div');
    replyDiv.className = 'reply-context';
    const strong = document.createElement('strong');
    strong.textContent = '@' + replyParentUser;
    replyDiv.appendChild(document.createTextNode('↳ Replying to '));
    replyDiv.appendChild(strong);
    replyDiv.appendChild(document.createTextNode(': ' + replyParentBody));
    row.appendChild(replyDiv);
  }

  const timeSpan = document.createElement('span');
  timeSpan.className = 'timestamp';
  timeSpan.textContent = time;
  row.appendChild(timeSpan);

  if (settings.badges === 'icons' && badgesTag) {
    badgesTag.split(',').forEach(entry => {
      const info = badgeMap.get(entry);
      if (info) {
        const img = document.createElement('img');
        img.referrerPolicy = 'no-referrer';
        img.src = info.url;
        img.alt = info.title;
        img.title = info.title;
        img.className = 'chat-badge-icon';
        row.appendChild(img);
      }
    });
    if (isFirstMsg) row.appendChild(makeBadge('1ST', 'first'));
  } else if (settings.badges !== 'hidden') {
    if (isBroadcaster) row.appendChild(makeBadge('HOST', 'broadcaster'));
    if (isMod) row.appendChild(makeBadge('MOD', 'mod'));
    if (isVip) row.appendChild(makeBadge('VIP', 'vip'));
    if (isSub) row.appendChild(makeBadge('SUB', 'sub'));
    if (isFirstMsg) row.appendChild(makeBadge('1ST', 'first'));
  }

  if (bitsAmount > 0 && settings.events) {
    row.appendChild(makeBadge(bitsAmount + ' BITS', 'bits-pill'));
  }

  const userSpan = document.createElement('span');
  userSpan.className = 'username';
  userSpan.style.color = safeColor;
  userSpan.title = 'View ' + displayName + ' card';
  userSpan.textContent = isAction ? displayName + ' ' : displayName + ':';
  userSpan.onclick = () => openViewerCard(loginName);
  row.appendChild(userSpan);

  const msgSpan = document.createElement('span');
  msgSpan.className = 'message-text';
  if (isAction) {
    msgSpan.style.color = safeColor;
    msgSpan.style.fontStyle = 'italic';
  }
  msgSpan.appendChild(buildMessageFragment(text, tags['emotes'], isAction ? 8 : 0, bitsAmount > 0));
  row.appendChild(msgSpan);

  chatContainer.appendChild(row);

  while (chatContainer.children.length > MAX_MESSAGES) {
    chatContainer.removeChild(chatContainer.firstChild);
  }

  if (!isPaused) {
    chatContainer.scrollTop = chatContainer.scrollHeight;
  }
}
function makeBadge(label, cls) {
  const b = document.createElement('span');
  b.className = 'badge ' + cls;
  b.textContent = label;
  return b;
}

function getCheermoteTierInfo(amount) {
  if (amount >= 10000) return { tier: '10000', color: '#f43021' };
  if (amount >= 5000) return { tier: '5000', color: '#0099fe' };
  if (amount >= 1000) return { tier: '1000', color: '#1db2a5' };
  if (amount >= 100) return { tier: '100', color: '#9c3ee8' };
  return { tier: '1', color: '#979797' };
}

function buildCheermoteNode(word, createEmoteImg) {
  const match = word.match(/^([a-zA-Z]+)(\d+)$/);
  if (!match) return null;
  const prefix = match.at(1).toLowerCase();
  const amount = parseInt(match.at(2), 10);
  if (amount <= 0 || !CHEERMOTE_PREFIXES.has(prefix)) return null;

  const { tier, color } = getCheermoteTierInfo(amount);
  const cheerUrl = makeUrl(['d3aqoihi2n8ty8.cloudfront.net', 'actions', prefix, 'dark', 'animated', tier, '2.gif']);

  const wrap = document.createElement('span');
  wrap.style.display = 'inline-flex';
  wrap.style.alignItems = 'center';
  wrap.style.gap = '2px';

  const img = createEmoteImg(cheerUrl, word);
  img.onerror = () => {
    img.onerror = null;
    img.src = makeUrl(['d3aqoihi2n8ty8.cloudfront.net', 'actions', 'cheer', 'dark', 'animated', tier, '2.gif']);
  };
  wrap.appendChild(img);

  const numSpan = document.createElement('span');
  numSpan.textContent = amount;
  numSpan.style.color = color;
  numSpan.style.fontWeight = '800';
  wrap.appendChild(numSpan);

  return wrap;
}

function buildMessageFragment(text, twitchEmoteTag, offset = 0, hasBits = false) {
  const frag = document.createDocumentFragment();
  const nativeRanges = [];

  if (twitchEmoteTag) {
    twitchEmoteTag.split('/').forEach(group => {
      const colonPos = group.indexOf(':');
      if (colonPos === -1) return;
      const id = group.slice(0, colonPos);
      const positions = group.slice(colonPos + 1);
      positions.split(',').forEach(range => {
        const dashPos = range.indexOf('-');
        if (dashPos === -1) return;
        const start = Number(range.slice(0, dashPos)) - offset;
        const end = Number(range.slice(dashPos + 1)) - offset;
        if (start >= 0) nativeRanges.push({ start, end, id });
      });
    });
    nativeRanges.sort((a, b) => a.start - b.start);
  }

  const chars = Array.from(text);
  let cursor = 0;

  const createEmoteImg = (src, code) => {
    const img = document.createElement('img');
    img.referrerPolicy = 'no-referrer';
    img.src = src;
    img.alt = code;
    img.title = code;
    img.className = 'emote';
    img.onerror = () => {
      img.onerror = null;
      if (src.includes('/default/dark/')) {
        img.src = src.replace('/default/dark/', '/static/dark/');
      }
    };
    return img;
  };

  const appendTextWithThirdPartyEmotes = (chunk) => {
    const words = chunk.split(/(\s+)/);
    for (const word of words) {
      if (hasBits) {
        const cheerNode = buildCheermoteNode(word, createEmoteImg);
        if (cheerNode) {
          frag.appendChild(cheerNode);
          continue;
        }
      }
      if (emoteMap.has(word)) {
        frag.appendChild(createEmoteImg(emoteMap.get(word), word));
      } else if (word.startsWith('http://') || word.startsWith('https://')) {
        const link = document.createElement('a');
        link.href = word;
        link.textContent = word;
        link.className = 'chat-link';
        link.title = 'Open link in default browser';
        link.onclick = (e) => {
          e.preventDefault();
          openInBrowser(word);
        };
        frag.appendChild(link);
      } else {
        frag.appendChild(document.createTextNode(word));
      }
    }
  };

  for (const { start, end, id } of nativeRanges) {
    if (start > cursor) {
      appendTextWithThirdPartyEmotes(chars.slice(cursor, start).join(''));
    }
    const emoteCode = chars.slice(start, end + 1).join('');
    const nativeEmoteUrl = makeUrl(['static-cdn.jtvnw.net', 'emoticons', 'v2', id, 'default', 'dark', '2.0']);
    frag.appendChild(createEmoteImg(nativeEmoteUrl, emoteCode));
    cursor = end + 1;
  }

  if (cursor < chars.length) {
    appendTextWithThirdPartyEmotes(chars.slice(cursor).join(''));
  }

  return frag;
}

function ensureReadableColor(hex) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#bf94ff';
  let r = parseInt(clean.slice(0, 2), 16);
  let g = parseInt(clean.slice(2, 4), 16);
  let b = parseInt(clean.slice(4, 6), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  if (luminance < 95) {
    const boost = 95 - luminance;
    r = Math.min(255, Math.round(r + boost));
    g = Math.min(255, Math.round(g + boost));
    b = Math.min(255, Math.round(b + boost));
  }
  return 'rgb(' + r + ', ' + g + ', ' + b + ')';
}

function addSystemMessage(msg) {
  const div = document.createElement('div');
  div.className = 'chat-line system-msg';
  div.textContent = msg;
  chatContainer.appendChild(div);
}

initSettingsUI();
if (settings.channel) {
  connectToChannel(settings.channel);
}
