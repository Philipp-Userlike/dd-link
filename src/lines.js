// Putting the user through: for one call, what they say goes to another chat than the usual one ("line"), and that
// chat is heard. Which chat a call goes to stands with the call, so the next call begins with the usual one again.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fill, FOR_AGENT } from './instructions.js';

const TEXT = fileURLToPath(new URL('../put-through.md', import.meta.url));

/** What a chat has to know that never spoke with the user this way: it goes along with the first message. */
export const briefing = (values) => fill(fs.readFileSync(TEXT, 'utf8'), values) + fs.readFileSync(FOR_AGENT, 'utf8');

/** The call the user is in: the one they said something in last. */
function callNow(store) {
  const c = store.get("select c.* from calls c join devices d on d.id=c.device left join messages m on m.call=c.id and m.device=c.device where c.state='on' and d.revoked is null group by c.device, c.id order by max(m.seq) desc limit 1");
  if (!c) throw new Error('No call is on. A new one begins with the usual chat.');
  return c;
}

/** Only notes where the call goes; the running service does the rest (core.js). look(chat) -> {title}, throws if there is no such chat. */
export async function putThrough(store, connector, chat) {
  if (!connector.line) throw new Error('Only an agent in bb can put the user through to another chat.');
  callNow(store);
  const { title } = await connector.look(chat);
  store.tx(() => {
    const call = callNow(store);
    store.run('update calls set line=? where device=? and id=?', chat, call.device, call.id);
    store.run("insert into lines (chat,title,since,state) values (?,?,?,'on') on conflict(chat) do update set title=excluded.title, since=case when state='off' then excluded.since else since end, state='on'", chat, title, Date.now());
    store.setKv('instructed:' + chat, null);
  });
  return title;
}

export function putBack(store) {
  const call = callNow(store);
  store.run('update calls set line=null where device=? and id=?', call.device, call.id);
}
