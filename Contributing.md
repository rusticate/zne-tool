<p align="center">
  <img src="https://img.shields.io/badge/-contributing-2ECC71?style=for-the-badge">
</p>

---

<h3 align="center">setup</h3>

```bash
git clone https://github.com/your-repo/zne-tool.git
cd zne-tool
uv sync
```

---

<h3 align="center">project structure</h3>

```
zne-tool/
├── core/           core modules
├── ui/
│   ├── screens/    screen definitions
│   ├── components/ components
│   └── commands/   command registry
├── styles/         css for textual
├── typescript/     deno runtime
│   ├── cloner/    site cloner module
│   └── mod.ts     entry point
└── zne.py          entry point
```

---

<h3 align="center">guidelines</h3>

<p align="center">

| | |
|:--|:--|
| python | 3.11+ |
| deps | `uv add <pkg>` |
| models | `msgspec.Struct` |
| imports | minimal, lazy |
| style | no comments, no docstrings |

</p>

---

<h3 align="center">adding a screen</h3>

1. create `ui/screens/<name>_screen.py`
2. create `styles/<name>.css`
3. register in `ui/commands.py`
4. add route in `ui/app.py`

<h3 align="center">adding a core module</h3>

1. create `core/<name>.py`
2. use `msgspec.Struct` for data types
3. lazy-import heavy deps
4. keep self-contained

---

<h3 align="center">pull requests</h3>

<p align="center">
  fork → branch → changes → <a href="https://github.com/your-repo/zne-tool/compare">open a pr</a>
</p>
