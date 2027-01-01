# village-frostgard-night

![A Frostgard village street at night](village-frostgard-night.jpg)

A Frostgard village street at night.

Version 0.3, commit ebabb91b5 with changes not yet committed, 1920 × 1080, drawn by WebGPU, at the quality the Lab starts with.

Take it again:

```sh
npm run screenshots -- village-frostgard-night
```

By hand: give this to the tool `lab_picture` of `tools/lab-mcp`, or set the same in the Lab (`npm run dev`).

```json
{
  "mode": "village",
  "village": {
    "people": "frostgard"
  },
  "time": "night",
  "scene": {
    "snow": 0.8,
    "flakes": 0.5
  },
  "camera": {
    "street": 1.65
  }
}
```
