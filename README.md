# Tactical Edge Mesh

A peer-to-peer situational awareness demo. A few "unit" agents share their
positions on a live map with no central server. If a node drops off the network
it keeps running on its own and re-syncs when it reconnects.

Built on top of Ditto's edge sync SDK.

## Pieces

- cpp-units/ - headless C++ agents. Each one publishes its position every couple
  seconds and watches everyone else. Run as many as you want, one process each.
- web-map/ - a React map that subscribes to the shared markers and draws each
  unit live on a grid. There's a sync toggle to simulate a node getting cut off,
  watch it freeze, then snap back when you turn sync back on.

The C++ side and the web side talk to each other through the same Ditto app.

## Running it

You'll need Linux or WSL, GCC 11+, CMake, Make, Node 18+, and a free Ditto app
from portal.ditto.live.

Copy .env.sample to .env and fill in your Ditto credentials.

C++ units:

    cd cpp-units
    make build
    ./build/taskscpp --unit-id unit-1 --callsign Bravo-7

Each extra unit needs its own data dir:

    HOME=~/peer2home ./build/taskscpp --unit-id unit-2 --callsign Alpha-3

Web map:

    cd web-map
    npm install
    npm run dev

Open the localhost URL it prints. Units show up and move in real time.

## Notes

Built on Ditto's MIT-licensed quickstart (DittoLive, Inc.). I added the marker
model, the unit agents, the partition toggle, and the map UI.
