# FretXR

**Learn guitar in mixed reality, on your own guitar.** Glowing notes fly down a glass highway toward the string and fret you need to play, while you still see your real room and your real guitar. Made for Meta Quest, and it runs in the browser.

![FretXR preview](docs/preview.png)

**[Open FretXR](https://jamesvargasdiaz2010-pixel.github.io/Fretxr/)** · **[Download the code (.zip)](https://github.com/jamesvargasdiaz2010-pixel/Fretxr/archive/refs/heads/main.zip)**

## Get it on your Quest

1. In the headset, open **Meta Quest Browser** and go to the link above.
2. Press **Install app** if the button shows. If not, look for the install option in the browser's menu. Installing is optional, since it also works as a normal page.
3. Press **Enter mixed reality** and allow the microphone, so it can hear you play.
4. Touch your controller to three spots on your guitar: the nut at the low E string, the nut at the high E string, and the 12th fret. Pull the trigger at each one.
5. Pick a song and press **Start**. Pull the trigger to pause. Squeeze the grip to line the guitar up again.

After the first visit it is saved on the headset and works offline.

On a phone or computer, the same link plays a 3D preview. No headset needed.

## What it does

- Lights up only the frets you need, and moves with you along the neck
- Shows long notes as trails, so you can see how long to hold
- Listens through the microphone and scores each note
- **Play** keeps going, **Wait** pauses until you hit the note, **Watch** just shows you
- Speed from 40% to 150%
- Notes can land just in front of your guitar or right on your real strings

## Not done yet

- Chords (it hears one note at a time)
- Loading your own songs
- Scoring how long you hold a note

## Also in here

[**Note finder**](https://jamesvargasdiaz2010-pixel.github.io/Fretxr/notes/) turns a recording into guitar tab or piano notes, right on your device.

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `app.js` | Songs, lining up the guitar, listening, scoring, menus |
| `gfx.js` | Everything you see during a song |
| `sw.js` | Saves the app for offline use |
| `notes/` | Note finder |

To run it yourself, serve the folder with any web server (such as `python3 -m http.server`). Opening `index.html` by double-clicking won't work.

Uses [three.js](https://threejs.org) (MIT) and the Chakra Petch font (OFL).
