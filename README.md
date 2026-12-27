# Hotel Mirador 37, Benidorm

A hotel website with real online booking, two 3D views, and a guide to Benidorm.
Mirador 37 is a made-up hotel: names, prices and rooms are examples to replace.

## Run it

You need Node 22.13 or newer. No database to install: bookings go in a file.

```bash
npm install
npm run dev          # http://localhost:5173, updates as you edit
```

Finished version:

```bash
npm run build
npm start            # serves dist/ and the booking API on port 5173 (PORT=... to change)
```

| Setting | What it does |
| --- | --- |
| `PORT` | Port to listen on. Default 5173 |
| `ADMIN_TOKEN` | A long secret. Turns on the staff bookings list at `/staff` |
| `DATA_DIR` | Folder for `bookings.db`. Default `data/`. Back it up |

## What's in it

- **Home** (`index.html`): 3D bay with four times of day, quick search, the 3D tower that shows each room type by floor, facilities timetable, Benidorm guide (beaches, town, day trips, weather, transport, festivals, emergencies), drawn map with directions, questions.
- **Book** (`/book`): dates and guests, rooms that fit and are free, meals and extras, guest details. Pay at the hotel. Confirmation with a reference and a calendar file.
- **My booking** (`/manage`): look up with reference and email, cancel online.
- **Staff** (`/staff`): list of bookings, needs `ADMIN_TOKEN`.
- **Small print** (`/legal`): booking terms, privacy, accessibility. Drafts, need a lawyer.

## Changing hotel facts

Almost everything is in [shared/hotel.json](shared/hotel.json): name, rooms, floors, how many of each, prices per season, meals, extras, facilities, questions. The site and the server both read it, so prices always match.

Texts about Benidorm, routes and the hero are written in [index.html](index.html). The map pins are in [src/render.js](src/render.js).

After changing room colours or floors, redraw the still pictures: start the site, then `npm run posters`.

## How booking works

- [server/server.mjs](server/server.mjs) is the whole backend: Node's built-in HTTP server and SQLite.
- The server checks every price and every night again before saving, so two people can never get the last room.
- Sending the same booking twice (double tap, bad connection) gives one booking, not two.
- Parking spaces are counted like rooms.
- No card details are ever asked for. Payment is at the hotel.
- **Not done yet:** sending emails. Add it where the server logs `booked ...`.

## Testing

```bash
npm run build
ADMIN_TOKEN=some-key npm start
ADMIN_TOKEN=some-key npm run check     # in a second window
```

It uses your Chrome to book a room on a phone screen, look it up, cancel it, check the staff list, and run accessibility checks (axe) on every page at phone and desktop width.

## 3D

Made in code with three.js, no model files. It loads only when the view is on screen, pauses when off screen, and stays still for people who ask for reduced motion. On weak devices or with data saving it waits for a tap. Without WebGL the still pictures show instead. Visitors can turn it off.

## Privacy

No cookies, no analytics, no outside fonts or maps. Directions open Google Maps or OpenStreetMap only when pressed.
