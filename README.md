# Gravetide server

The meeting point for camps in Gravetide, a co-op survival game for up to four players. The game itself is not in here: only the server and the rules of the night.

- Runs every camp (20 steps a second) and sends each phone only what changed.
- Remembers nothing for good. Every phone keeps a signed copy of its camp and can open it again after the server has slept.
- Keeps the world list of nights held.

## Run it

```
npm install
npm start
```

It listens on port 8080, or on `PORT`. In the game, open "Play with friends" and type the address under "Game server".

## Put it on Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/vansh778855/gravetide-server)

`render.yaml` describes the service. The free plan sleeps after 15 quiet minutes and needs about a minute to wake up; the game waits for it.

`where.json` tells the game where the server lives, should it ever move.
