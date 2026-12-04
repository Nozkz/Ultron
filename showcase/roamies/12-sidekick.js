// The chosen sidekick: the LED matrix dither blob, without the drips, with the agent layer on top.
Roamie.register(Roamie.ditherKit({
  id: 'sidekick', label: 'Sidekick', matrix: true, pixel: 1.3, glow: 0.55, speed: 80,
  pal: [[13, 4, 5], [92, 10, 16], [205, 22, 30], [255, 58, 48], [255, 232, 226]],
  plugin: (kit) => Roamie.agentPlugin?.(kit) ?? null,
}));
