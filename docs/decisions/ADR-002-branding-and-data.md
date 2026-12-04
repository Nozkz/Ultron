# ADR-002: Rebrand the UI, keep the data paths
Visible text, window titles, tray tooltip and menus say ULTRON. The data folder (~/Roamies/Data), the Windows
Run registry value and the ROAMIES_* environment variables keep their names: renaming them would orphan
existing memory, sessions and start-at-login entries. A later migration can move them with a copy-and-verify step.
The face is drawn on a 2D canvas with real 3D projection (meets the idle CPU budget today); the WebGL/three.js
core using the Meshy head model replaces it once the model is downloaded and decimated.
