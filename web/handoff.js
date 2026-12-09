// Board presence, pinging a session, and copying handoff instructions for the selected app.

import { S, on, activeSay, agentName, nameOf } from './store.js';
import { h, modal, ago, toast } from './util.js';
import { icons } from './icons.js';

let card = null;
let pending = null; // a board to hand over as soon as it opens
// The apps a board can be handed to: the agent's name there, and what its sessions are called.
const APPS = { claude: 'Claude Code', codex: 'Codex' };
let preferredAgent = 'claude';
try { if (localStorage.getItem('sb.handoffAgent') === 'codex') preferredAgent = 'codex'; } catch {}

// `sent` names notes just sent while nobody was listening ("2 notes", "a render request").
export function handOff({ sent = null } = {}) {
  if (!S.board) return;
  card?.close();
  const slug = S.slug, { title, owner } = S.board;
  // the agent that has the board, else the app picked last time
  let agent = APPS[S.presence.agent] ? S.presence.agent : preferredAgent;
  const many = / and /.test(sent || '') || +(/^\d+/.exec(sent || '')?.[0] ?? 1) > 1;
  let request, loading;
  const message = h('textarea.field.handoff-text', { readOnly: true, rows: 4, 'aria-label': 'Handoff message' });
  const copy = h('button.text-btn.primary', {
    onclick: async () => {
      const copiedRequest = request;
      try { await navigator.clipboard.writeText(message.value); } catch {
        if (!current(copiedRequest)) return;
        message.select();
        if (!document.execCommand('copy')) return toast('Copy the selected message manually', { err: true });
      }
      if (current(copiedRequest)) copy.textContent = 'Copied';
    },
  }, 'Copy message');
  const choices = Object.entries(APPS).map(([value, label]) => [value,
    h('button', { type: 'button', onclick: () => {
      if (agent === value) return;
      agent = preferredAgent = value;
      try { localStorage.setItem('sb.handoffAgent', value); } catch {}
      load();
    } }, label),
  ]);
  const status = h('div.handoff-status', { role: 'status' });
  const codexHint = h('p', S.presence.codexWake?.status === 'failed'
    ? 'Codex wake-up failed: paste the message below, or see sb wake status.'
    : S.presence.codexWake ? 'Each Send on this board is queued for its linked Codex chat.'
      : 'Codex hears a Send only while its turn is open. To have Cutroom queue each Send for a chat instead: sb wake bind <chat-uuid>.');
  const heading = h('h2#handoffTitle'), how = h('p');
  const el = h('div.handoff', { role: 'dialog', 'aria-labelledby': 'handoffTitle' },
    heading,
    h('div.seg.handoff-clients', { role: 'group', 'aria-label': 'Agent app' }, choices.map(([, button]) => button)),
    how, codexHint, message,
    status,
    h('div.row', h('button.text-btn', { onclick: () => close() }, 'Close'), copy));
  const closeModal = modal([el]);
  function close() {
    request?.abort();
    closeModal();
  }
  function current(controller) {
    return !controller.signal.aborted && el.isConnected && S.slug === slug;
  }
  const wasListening = S.presence.watching > 0;
  function update() {
    const listening = S.presence.watching > 0;
    if (loading) status.replaceChildren(h('span.wait', h('span.spin'), 'Loading the message…'));
    else if (!message.value) status.replaceChildren('Couldn’t load the message. ', h('button.link', { onclick: load }, 'Retry'));
    else if (listening) status.replaceChildren(h('span.ok', h('span', { html: icons.check }), `${S.board.owner || agentName()} is listening.`));
    else status.replaceChildren(h('span.wait', h('span.spin'), `Waiting for a ${nameOf(agent)} session to start listening…`));
    // it has the board now: the dialog has done its job
    if (listening && !wasListening) setTimeout(() => el.isConnected && close(), 1800);
  }
  async function load() {
    request?.abort();
    const controller = request = new AbortController();
    const params = new URLSearchParams({ agent });
    if (sent) params.set('sent', sent);
    for (const [value, button] of choices) {
      button.classList.toggle('on', value === agent);
      button.setAttribute('aria-pressed', String(value === agent));
    }
    codexHint.hidden = agent !== 'codex';
    const name = nameOf(agent), app = APPS[agent];
    heading.textContent = sent ? `Sent, but no ${name} session is listening` : owner ? `Get ${name} back on “${title}”` : `Hand “${title}” to ${name}`;
    how.textContent = sent
      ? `${sent[0].toUpperCase() + sent.slice(1)} ${many ? 'are' : 'is'} marked as sent. Paste this into ${owner ? `${owner}’s session` : `a ${app} session`} so it picks ${many ? 'them' : 'it'} up and keeps listening:`
      : `Paste this into a ${app} session: a new one, or one you have open. ${owner ? 'It picks the board up where it left off' : 'It owns the board from then on, fills it in and lays the idea out'}, and listens for your notes.`;
    message.value = '';
    message.style.height = '';
    copy.disabled = true;
    copy.textContent = 'Copy message';
    loading = true;
    update();
    try {
      const r = await fetch(`/api/boards/${encodeURIComponent(slug)}/handoff?${params}`, { signal: controller.signal });
      const { text } = await r.json();
      if (!r.ok || typeof text !== 'string' || !text) throw new Error('No handoff message received');
      if (!current(controller)) return;
      message.value = text;
      message.style.height = `${Math.min(360, message.scrollHeight + 2)}px`;
      copy.disabled = false;
    } catch {
      if (!current(controller)) return;
    }
    loading = false;
    update();
  }
  card = { el, slug, close, update };
  load();
  choices.find(([value]) => value === agent)[1].focus();
}

// Whether the agent has this board, from the server's presence `p`: listening for notes (a green light that
// pings), working on notes it was given (orange: what you send now reaches it when it's done), not
// listening (red), or no session yet (grey). `word` names the state; `tip` says what it means for you.
export function agentState(owner, p = S.presence) {
  if (p.watching > 0 || (p.answeringUntil || 0) > Date.now()) return { key: 'listening', light: 'is-on is-live', word: 'Listening', tip: 'Notes you send reach it the moment you send them.' };
  if ((p.busyUntil || 0) > Date.now()) return { key: 'busy', light: 'is-work', word: 'Working', tip: 'On the notes it was given. What you send now reaches it the moment it’s done.' };
  if (owner) return { key: 'away', light: 'is-off', word: 'Not listening', tip: 'Notes you send wait until it listens again.' };
  return { key: 'none', light: 'is-none', word: 'No session yet', tip: `No ${APPS[p.agent] || APPS[preferredAgent]} session has this board yet.` };
}
export const reachable = (owner, p = S.presence) => ['listening', 'busy'].includes(agentState(owner, p).key);
// Where the agent answers a ping: "your Claude Code windows".
const windows = () => `your ${APPS[S.presence.agent] || nameOf(S.presence.agent)} windows`;

// What to do about the agent, wherever it's offered: ping a session that's there (to find its window), get
// one back, or hand the board over.
export const agentAct = () => (reachable(S.board?.owner) ? ping() : handOff());

// Find the session's window among several: it says which board it's on, in that window. A session
// waiting for notes hears it at once; a busy one when it's done.
export async function ping() {
  const slug = S.slug;
  try {
    const r = await fetch(`/api/boards/${encodeURIComponent(slug)}/ping`, { method: 'POST' });
    if (!r.ok) throw new Error('Ping failed');
    const { heardNow } = await r.json();
    if (S.slug === slug) toast(heardNow ? `Pinged: look for its line in ${windows()}` : 'Pinged: it answers in its window the moment it’s done');
  } catch {
    if (S.slug === slug) toast('The ping didn’t go through', { err: true });
  }
}

// The card on the agent's light: the state, which session it is, what it's doing, and the one thing to do
// about it: ping it, get it back, or hand the board over.
export function presenceCard() {
  const b = S.board;
  if (!b) return null;
  const p = S.presence, st = agentState(b.owner, p), say = activeSay();
  const pinged = p.ping && Date.now() - p.ping.at < 10 * 60_000 ? p.ping : null;
  const near = st.key === 'listening' || st.key === 'busy';
  const wakeFailed = p.codexWake?.status === 'failed';
  return [
    h('div.tip-head', h('i.light', { class: st.light }), st.word),
    b.owner && h('div.tip-who', b.owner),
    h('div.tip-text', st.tip),
    p.codexWake && h('div.tip-sub', wakeFailed ? 'Codex wake-up failed: see sb wake status.' : 'Each Send is queued for the linked Codex chat.'),
    say && h('div.tip-say', say.text),
    st.key === 'busy' && p.lastAgentAt > 0 && h('div.tip-sub', `Last heard from ${ago(new Date(p.lastAgentAt).toISOString())}`),
    pinged && near && h('div.tip-ping', pinged.heard ? `It heard your ping: look for its line in ${windows()}.` : 'Pinged: it answers in its window the moment it’s done.'),
    h('div.tip-actions', near && h('span.tip-hint', 'Ping it to find its window'),
      near ? h('button.text-btn', { onclick: () => ping() }, pinged ? 'Ping again' : 'Ping')
        : h('button.text-btn', { onclick: () => handOff() }, b.owner ? 'Get it back…' : `Hand to ${agentName()}…`),
      near && wakeFailed && h('button.text-btn', { onclick: () => handOff() }, 'Get it back…')),
  ];
}

// After making a board: hand it over once the editor has opened it.
export const handOffWhenOpen = slug => { pending = slug; };

on('presence', () => card?.el.isConnected && card.slug === S.slug && card.update());
on('board-opening', () => { card?.close(); card = null; });
on('board-deleted', slug => { if (card?.slug === slug) { card.close(); card = null; } });
on('open', () => { if (pending && pending === S.slug) { pending = null; handOff(); } });
