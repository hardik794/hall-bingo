# Hall Bingo — Render Ready

A 5x5 multiplayer Bingo game with:

- Random Place Numbers or Manual Place Numbers (1 → 25)
- Cards lock when the round starts
- Five completed lines required for Bingo
- B-I-N-G-O tracker (one letter per completed line)
- Multiplayer room limit of 4 players
- Cyclic first player each new round
- Host QR code for joining
- Socket.IO live game synchronization
- Solo mode

## Deploy to Render

1. Put this project in a GitHub repository.
2. In Render, choose **New → Web Service** and connect the repository.
3. Render can use the included `render.yaml`, or enter:
   - **Runtime:** Node
   - **Build Command:** `npm ci`
   - **Start Command:** `npm start`
4. Deploy the service.
5. Open the Render URL (for example `https://your-game.onrender.com`).
6. Choose **Open a Room**, enter the host name, and create the room.
7. The host sees a QR code. Up to 3 additional players can scan it.

The server uses `PORT` supplied by Render automatically. When deployed on Render, room QR codes use `RENDER_EXTERNAL_URL` so they point to the public game URL.

## Important free-tier note

A free Render web service may sleep after a period without traffic. When someone opens the site again, it can take a short time to wake up. For a live Bingo event, open the game shortly before play and keep the host page open.

## Local use

```bash
npm install
npm start
```

Then open `http://localhost:3000` or the machine's LAN address from other devices on the same Wi-Fi.

## Room rules

- Maximum 4 players.
- The starting player rotates each new round: player 1, then player 2, player 3, player 4, and back to player 1.
- Every player must press **Ready** before the round starts.
- Once the first number is called, cards cannot be changed.
