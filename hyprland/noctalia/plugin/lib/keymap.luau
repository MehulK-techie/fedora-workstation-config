-- MK Edition: the keys inside each panel, in one place. The panels print their footers from this and
-- Super+/ lists it, so a key that is shown is a key a panel answers to (tests/check-plugin.py makes
-- sure each one is both captured in plugin.toml and handled).
return {
  card = {
    group = "Dial & Media",
    name = "In the card",
    { "← →", "Turn the dial" },
    { "↑ ↓", "What the dial turns" },
    { "1-4", "Volume, brightness, song, power" },
    { "Space", "Play or pause" },
    { "N P", "Next, previous song" },
    { "M", "Mute" },
  },
  clips = {
    group = "Clipboard & Snip",
    name = "In the clipboard",
    { "↑ ↓", "Choose" },
    { "Enter", "Copy" },
    { "1-9", "Copy that one" },
    { "P", "Pin" },
    { "Delete", "Remove" },
    { "Tab", "Filter" },
    { "Type", "Search" },
  },
  walls = {
    group = "Wallpaper",
    name = "In the strip",
    { "← →", "Choose" },
    { "Enter", "Use it" },
    { "R", "Shuffle" },
    { "Wheel", "Move along" },
  },
  split = {
    group = "Windows",
    name = "In the split panel",
    { "1-8", "Use that one" },
    { "Arrows", "Choose" },
    { "Enter", "Use it" },
  },
  overview = {
    group = "Essentials",
    name = "In the overview",
    { "Type", "Find a window or an app" },
    { "Arrows", "Choose" },
    { "Enter", "Go there" },
    { "Delete", "Close the window" },
  },
}
