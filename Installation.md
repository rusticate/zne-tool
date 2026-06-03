<p align="center">
  <img src="https://img.shields.io/badge/-installation-0078D4?style=for-the-badge">
</p>

<h3 align="center">prerequisites</h3>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.11+-3776AB?style=flat-square&logo=python&logoColor=white">
  <img src="https://img.shields.io/badge/uv-recommended-4C78DB?style=flat-square&logo=uv">
</p>

---

<h3 align="center">uv <sup>**highly** recommended</sup></h3>

```bash
git clone https://github.com/fuhnut/zne-tool
cd zne-tool
uv sync
```

<h3 align="center">run</h3>

```bash
uv run zne.py
```

---

<details>
<summary><strong>install with pip</strong></summary>

```bash
git clone https://github.com/fuhnut/zne-tool.git
cd zne-tool
python -m venv .venv
source .venv/bin/activate  # windows: .venv\Scripts\activate
pip install -r requirements.txt
python zne.py
```

</details>

---

<h3 align="center">uninstall</h3>

```bash
python uninstall.py
```

---

<h3 align="center">add <code>zne</code> to PATH</h3>

<p align="center">
  on first run, zne will prompt to install itself to your PATH automatically.<br>
  just press <kbd>y</kbd> and restart your terminal.<br><br>
  you should now be able to run the tool by just typing <code>zne</code>!
</p>

<details>
<summary><strong>manual setup</strong></summary>

<p>

<strong>linux / macos</strong> — add to your shell config (<code>~/.bashrc</code>, <code>~/.zshrc</code>, etc):

```bash
export PATH="$HOME/.local/bin:$PATH"
```

<strong>windows</strong> — add to system PATH:

```
%APPDATA%\Python\Scripts
```

</p>

</details>
