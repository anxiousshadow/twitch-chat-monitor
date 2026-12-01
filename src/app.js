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

let ws = null;
let isPaused = false;
let isZenFullscreen = false;
let emoteMap = new Map();
let badgeMap = new Map();
let messageTimestamps = [];
const MAX_MESSAGES = 250;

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
  compact: false,
  hoverPause: false,
  badgeVersion: 2
};

const savedRaw = JSON.parse(localStorage.getItem('chatMonitorSettings') || '{}');
if (!savedRaw.badgeVersion) {
  savedRaw.badges = 'icons';
  savedRaw.badgeVersion = 2;
}
let settings = { ...defaultSettings, ...savedRaw };

async function setZenFullscreen(enable) {
  isZenFullscreen = enable;
  document.body.classList.toggle('zen-fullscreen', enable);
  fullscreenToggleBtn.classList.toggle('active', enable);

  try {
    if (window.__TAURI__?.window) {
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

window.addEventListener('keydown', (e) => {
  if (e.key === 'F11') {
    e.preventDefault();
    setZenFullscreen(!isZenFullscreen);
  } else if (e.key === 'Escape' && isZenFullscreen) {
    setZenFullscreen(false);
  }
});

function saveAndApplySettings() {
  localStorage.setItem('chatMonitorSettings', JSON.stringify(settings));
  const root = document.documentElement;

  root.style.setProperty('--chat-font-size', `${settings.fontSize}px`);
  root.style.setProperty('--chat-font-weight', settings.fontWeight);
  root.style.setProperty('--emote-scale', settings.emoteScale);
  root.style.setProperty('--row-padding', settings.spacing);

  document.getElementById('font-label').textContent = `${settings.fontSize}px`;
  toggleCmdsBtn.textContent = settings.hideCommands ? '!Cmds: Off' : '!Cmds: On';
  toggleCmdsBtn.classList.toggle('active', settings.hideCommands);

  document.body.className = [
    settings.theme,
    settings.fontFamily,
    `badges-${settings.badges}`,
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
  msgRateEl.textContent = `${messageTimestamps.length} msg/m`;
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
  setStatus('connecting');
  addSystemMessage(`Connecting to #${channel} and loading badges + 7TV / BTTV / FFZ emotes...`);

  await Promise.allSettled([
    loadTwitchBadges(channel),
    loadThirdPartyEmotes(channel)
  ]);

  if (ws) {
    ws.onclose = null;
    ws.close();
  }

  ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');

  ws.onopen = () => {
    ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
    ws.send('PASS SCHMOOPIIE');
    ws.send(`NICK justinfan${Math.floor(10000 + Math.random() * 89999)}`);
    ws.send(`JOIN #${channel}`);
    setStatus('online');
    addSystemMessage(`Connected to #${channel} (${badgeMap.size} badges & ${emoteMap.size} third-party emotes loaded).`);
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
  statusDot.className = `dot ${state}`;
  statusDot.title = state.toUpperCase();
}

async function loadTwitchBadges(channelName) {
  try {
    const res = await fetch('https://twitch.tv', {
      method: 'POST',
      headers: {
        'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query: `query($login: String!) {
          badges { setID version title imageURL(size: DOUBLE) }
          user(login: $login) {
            broadcastBadges { setID version title imageURL(size: DOUBLE) }
          }
        }`,
        variables: { login: channelName }
      })
    });
    const json = await res.json();
    const globalList = json?.data?.badges || [];
    const channelList = json?.data?.user?.broadcastBadges || [];

    for (const b of globalList) {
      if (b?.setID && b?.version && b?.imageURL) {
        badgeMap.set(`${b.setID}/${b.version}`, { url: b.imageURL, title: b.title || b.setID });
      }
    }
    for (const b of channelList) {
      if (b?.setID && b?.version && b?.imageURL) {
        badgeMap.set(`${b.setID}/${b.version}`, { url: b.imageURL, title: b.title || b.setID });
      }
    }
  } catch (err) {
    console.warn('Could not load Twitch badge icons:', err);
  }
}

async function loadThirdPartyEmotes(channelName) {
  await Promise.allSettled([
    fetch('https://7tv.io')
      .then(r => r.json())
      .then(data => data.emotes?.forEach(e => emoteMap.set(e.name, `https://7tv.app{e.id}/2x.webp`))),
    fetch('https://betterttv.net')
      .then(r => r.json())
      .then(list => list.forEach(e => emoteMap.set(e.code, `https://betterttv.net{e.id}/2x`))),
    fetch('https://frankerfacez.com')
      .then(r => r.json())
      .then(data => {
        Object.values(data.sets || {}).forEach(set =>
          set.emoticons?.forEach(e => emoteMap.set(e.name, e.urls['2'] || e.urls['1']))
        );
      })
  ]);

  try {
    const userRes = await fetch(`https://ivr.fi{encodeURIComponent(channelName)}`);
    const userData = await userRes.json();
    const twitchId = Array.isArray(userData) ? userData[0]?.id : userData?.id;
    if (!twitchId) return;

    await Promise.allSettled([
      fetch(`https://7tv.io{twitchId}`)
        .then(r => r.json())
        .then(data => data.emote_set?.emotes?.forEach(e => emoteMap.set(e.name, `https://7tv.app{e.id}/2x.webp`))),
      fetch(`https://betterttv.net{twitchId}`)
        .then(r => r.json())
        .then(data => {
          [...(data.channelEmotes || []), ...(data.sharedEmotes || [])].forEach(e =>
            emoteMap.set(e.code, `https://betterttv.net{e.id}/2x`)
          );
        }),
      fetch(`https://frankerfacez.com{twitchId}`)
        .then(r => r.json())
        .then(data => {
          Object.values(data.sets || {}).forEach(set =>
            set.emoticons?.forEach(e => emoteMap.set(e.name, e.urls['2'] || e.urls['1']))
          );
        })
    ]);
  } catch (err) {
    console.warn('Could not load channel-specific emotes:', err);
  }
}
function parseAndRenderMessage(raw) {
  const tagPart = raw.startsWith('@') ? raw.slice(1, raw.indexOf(' ')) : '';
  const tags = {};
  tagPart.split(';').forEach(pair => {
    const [k, v] = pair.split('=');
    tags[k] = v || '';
  });

  const msgMatch = raw.match(/PRIVMSG #\S+ :(.*)$/);
  if (!msgMatch) return;
  let text = msgMatch[1];

  let isAction = false;
  if (text.startsWith('\u0001ACTION ')) {
    isAction = true;
    text = text.slice(8).replace(/\u0001$/, '');
  }

  if (settings.hideCommands && text.trim().startsWith('!')) return;

  messageTimestamps.push(Date.now());

  const displayName = tags['display-name'] || 'Chatter';
  const safeColor = ensureReadableColor(tags['color'] || '#9147ff');
  const badgesTag = tags['badges'] || '';
  const lowerText = text.toLowerCase();

  const isFirstMsg = tags['first-msg'] === '1';
  const isMod = badgesTag.includes('moderator/');
  const isBroadcaster = badgesTag.includes('broadcaster/');
  const isVip = badgesTag.includes('vip/');
  const isSub = badgesTag.includes('subscriber/') || badgesTag.includes('founder/');
  const isMention = lowerText.includes(`@${settings.channel}`);

  const keywordList = settings.keywords
    .split(',')
    .map(k => k.trim().toLowerCase())
    .filter(Boolean);
  const isKeywordMatch = keywordList.some(kw => lowerText.includes(kw));

  const row = document.createElement('div');
  row.className = 'chat-line';
  if (isFirstMsg) row.classList.add('first-msg');
  else if (isMention) row.classList.add('mention-msg');
  else if (isKeywordMatch) row.classList.add('keyword-msg');
  else if (isMod || isBroadcaster) row.classList.add('mod-msg');

  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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

  const userSpan = document.createElement('span');
  userSpan.className = 'username';
  userSpan.style.color = safeColor;
  userSpan.textContent = isAction ? `${displayName} ` : `${displayName}:`;
  row.appendChild(userSpan);

  const msgSpan = document.createElement('span');
  msgSpan.className = 'message-text';
  if (isAction) {
    msgSpan.style.color = safeColor;
    msgSpan.style.fontStyle = 'italic';
  }
  msgSpan.appendChild(buildMessageFragment(text, tags['emotes'], isAction ? 8 : 0));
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
  b.className = `badge ${cls}`;
  b.textContent = label;
  return b;
}

function buildMessageFragment(text, twitchEmoteTag, offset = 0) {
  const frag = document.createDocumentFragment();
  const nativeRanges = [];

  if (twitchEmoteTag) {
    twitchEmoteTag.split('/').forEach(group => {
      const [id, positions] = group.split(':');
      if (!positions) return;
      positions.split(',').forEach(range => {
        const [rawStart, rawEnd] = range.split('-').map(Number);
        const start = rawStart - offset;
        const end = rawEnd - offset;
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
      if (src.includes('/default/dark/')) {
        img.src = src.replace('/default/dark/', '/static/dark/');
      }
    };
    return img;
  };

  const appendTextWithThirdPartyEmotes = (chunk) => {
    const words = chunk.split(/(\s+)/);
    for (const word of words) {
      if (emoteMap.has(word)) {
        frag.appendChild(createEmoteImg(emoteMap.get(word), word));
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
    frag.appendChild(
      createEmoteImg(`https://jtvnw.net{id}/default/dark/2.0`, emoteCode)
    );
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
  return `rgb(${r}, ${g}, ${b})`;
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
