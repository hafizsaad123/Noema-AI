# noema-chat-service

A tiny independent socket.io mini-service that adds real-time delivery and
presence to the Noema AI workspace chat, on top of the standard Next.js REST
API. It is deliberately small: it holds no state of its own — every message is
persisted by the main app's API, then fanned out to the channel room.

## What it is

- **Real-time fan-out.** When a client emits `chat:send {channelId, body}`,
  the service POSTs the message to the Next.js API
  (`http://127.0.0.1:3000/api/channels/<id>/messages`), forwarding the caller's
  `noema_session` cookie (or a `token` supplied in the handshake `auth`
  payload). On success it broadcasts `chat:message {channelId, message}` to
  everyone in the `ch:<channelId>` room; on failure it emits
  `chat:error {channelId, error}` back to the sender only.
- **Presence.** `chat:join {channelId}` joins the room and broadcasts
  `chat:presence {channelId, count}`; `chat:leave {channelId}` leaves it.
  Presence is also refreshed when a socket disconnects.
- **No persistence of its own.** Auth, workspace access, validation and the
  activity log all stay in the Next.js API — the service is a thin relay.

## Protocol

| Client → server | Payload | Effect |
| --- | --- | --- |
| `chat:join` | `{ channelId }` | join room, broadcast `chat:presence` |
| `chat:send` | `{ channelId, body }` | persist via REST, broadcast `chat:message` |
| `chat:leave` | `{ channelId }` | leave room, broadcast `chat:presence` |

| Server → client | Payload |
| --- | --- |
| `chat:message` | `{ channelId, message }` |
| `chat:presence` | `{ channelId, count }` |
| `chat:error` | `{ channelId, error }` |

## Running it

The main Next.js app must be running on port 3000 (the service calls it
server-to-server at `http://127.0.0.1:3000`). Then:

```bash
cd mini-services/chat-service
bun install
bun run dev
```

The service listens on **port 3003** (fixed — no env). Browsers never talk to
that port directly: the frontend connects through the reverse proxy with

```ts
io('/?XTransformPort=3003', { transports: ['websocket', 'polling'] })
```

and the proxy routes the request to this service.
