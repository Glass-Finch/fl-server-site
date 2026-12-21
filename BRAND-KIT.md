# Brand Kit: Audio Queendom

Part of the Glass Finch family. The house brand is canonical in the [King Maki Lisk hub](https://github.com/makijurowski/KingMakiLisk/blob/main/BRAND-KIT.md). Audio Queendom's skin is its own: an industrial control panel, copper on black, the kind of screen you would expect to find bolted to a machine that spends money.

## Mood

A control plane for a very silly machine. It looks like mission control for a foundry: dark metal, copper fittings, monospace readouts, status lights. The joke is the premise (a playlist that buys domains); the design plays it completely straight, which is what makes it funny.

## Colour

From `src/app/globals.css`, the canonical source.

| Token | Hex | Role |
| --- | --- | --- |
| `--bg-primary` | `#0d0d0d` | the black backplane |
| `--bg-panel` | `#1a1514` | panels |
| `--bg-elevated` | `#252220` | raised surfaces |
| `--copper` | `#b87333` | the primary accent, the brand |
| `--copper-light` | `#cd7f32` | highlights and hover |
| `--copper-dark` | `#8b5a2b` | pressed and muted |
| `--copper-glow` | `rgba(184,115,51,0.3)` | the glow under live elements |
| `--status-live` | `#4ade80` | the one green: something is live and working |

Copper is the whole identity. Green means live. Keep the palette tight and metallic; this is a panel, not a poster.

## Type

**System monospace.** Readouts, logs, domain names and commands all want a mono face, because this is a machine's dashboard and it should read like one. Uppercase headers, small sizes (`text-xs` / `text-sm`), tight and technical.

## Layout

Three panels: left (380px) the Spotify player and lyrics, centre (140px) the waveform, right (flex) the domain registry and sync logs. The waveform is canvas, rolling, synced to BPM. Status lights tell you at a glance what is live.

## Don't

- Don't brighten it. The darkness and the copper are the point.
- Don't add a second accent. Copper, plus green for live. That is the system.
- Don't make it cute. It is a control panel for something ridiculous, and it keeps a straight face.
