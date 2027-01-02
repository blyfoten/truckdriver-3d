# Backa Lastbil 3D

Ett 3D-spel där du backar lastbil med släp mot lastkajen på en industrigård.

## Köra lokalt

```bash
npm install
npm run dev
```

## Bygga

```bash
npm run build
npm run preview
```

## Styrning

- `W`/`S` eller pilar: gas och back
- `A`/`D` eller pilar: styr
- `C`: växla hyttvy och ovanifrån (valet sparas)
- `Q`/`E`: titta åt sidan i hytten, rotera vyn ovanifrån
- Ovanifrån: dra för att rotera och luta, scrolla eller nyp för att zooma, dubbelklicka för att återställa
- `Space`: broms
- `N`: radion av och på
- `R`: starta om banan

Under **Redigera ekipage** kan du ändra axelavstånd, kopplingspunkt, släplängd, bakre överhäng och max styrvinkel.

## Topplista

Varje bana har en topplista per standardekipage. Spelet skickar en inspelning av reglagen, och servern
(`server/server.js`) kör om den med samma regler (`src/run.ts`) och räknar själv ut tiden. Ändras reglerna
måste sida och server bytas samtidigt:

```bash
npm run scores   # topplistan lokalt, bredvid npm run dev
npm run deploy   # bygger och publicerar både spelet och topplistan
```

Tiderna ligger i `data/scores.json`. En rad kan tas bort för hand; det gäller direkt.
