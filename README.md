# Smart App Folders

Smart App Folders automatically groups applications in the GNOME app grid into
native folders based on the categories declared in their desktop application
files.

**The code was written entirely by AI tools. The extension has only been tested
on Ubuntu 26 with GNOME Shell 50**. Other GNOME Shell versions and
distributions have not been tested; the extension currently declares support
for GNOME Shell 50 only.

## Features

- Creates native app-grid folders for selected application categories.
- Uses the system's translated folder names where available.
- Lets you enable or disable automatic organization and choose which categories
  to organize in the extension preferences.
- Leaves applications explicitly assigned to other folders alone.
- Removes its managed folders from the app grid when disabled. Their settings
  are retained, so they can be restored by enabling the extension again.

A category folder is created when at least two eligible applications match it.
Applications without a matching selected category remain in the app grid.

## Installation

**Choose one of the following methods**. The extension currently supports GNOME
Shell 50.

### Install from a GitHub release

1. Open the [latest release](https://github.com/jomorespi/smart-app-folders/releases/latest)
   and download `smart-app-folders@jomorespi.shell-extension.zip`.

2. Install the downloaded package:

   ```sh
   gnome-extensions install --force "$HOME/Downloads/smart-app-folders@jomorespi.shell-extension.zip"
   ```

3. Enable the extension:

   ```sh
   gnome-extensions enable smart-app-folders@jomorespi
   ```

4. If GNOME does not detect the extension immediately, log out and back in.

### Install from a source checkout

1. Clone the repository and enter the project directory:

   ```sh
   git clone https://github.com/jomorespi/smart-app-folders.git
   cd smart-app-folders
   ```

2. Copy the extension files to your user extensions directory:

   ```sh
   EXTENSION_DIR="$HOME/.local/share/gnome-shell/extensions/smart-app-folders@jomorespi"
   mkdir -p "$EXTENSION_DIR"
   cp -a categoryFolders.js extension.js metadata.json prefs.js stylesheet.css schemas "$EXTENSION_DIR/"
   ```

3. Compile the GSettings schema:

   ```sh
   glib-compile-schemas "$EXTENSION_DIR/schemas"
   ```

4. Enable the extension:

   ```sh
   gnome-extensions enable smart-app-folders@jomorespi
   ```

5. If GNOME does not detect the extension immediately, log out and back in.
   You can then verify that it is installed and enabled with:

   ```sh
   gnome-extensions info smart-app-folders@jomorespi
   ```

### Install a packaged extension

1. Clone the repository and enter the project directory:

   ```sh
   git clone https://github.com/jomorespi/smart-app-folders.git
   cd smart-app-folders
   ```

2. Compile the GSettings schema and create the extension package:

   ```sh
   glib-compile-schemas schemas
   gnome-extensions pack --force \
     --extra-source=categoryFolders.js \
     --schema=schemas/org.gnome.shell.extensions.smart-app-folders.gschema.xml .
   ```

3. Install the package for your user account:

   ```sh
   gnome-extensions install --force smart-app-folders@jomorespi.shell-extension.zip
   ```

4. Enable the extension:

   ```sh
   gnome-extensions enable smart-app-folders@jomorespi
   ```

5. If GNOME does not detect the extension immediately, log out and back in.

## Configuration

Open the extension preferences from the Extensions application, or run:

```sh
gnome-extensions prefs smart-app-folders@jomorespi
```

Use the main switch to turn automatic organization on or off, and the category
switches to choose which folders the extension manages.

To disable the extension:

```sh
gnome-extensions disable smart-app-folders@jomorespi
```

## Uninstallation

Disable the extension, then remove its installed directory:

```sh
gnome-extensions disable smart-app-folders@jomorespi
rm -r "$HOME/.local/share/gnome-shell/extensions/smart-app-folders@jomorespi"
```

## Troubleshooting

Check whether GNOME recognizes the extension and its current state:

```sh
gnome-extensions info smart-app-folders@jomorespi
```

View GNOME Shell messages for the current session:

```sh
journalctl --user -f
```

## License

The extension is licensed under GPL-2.0-or-later (GNU General Public License
version 2 or, at your option, any later version). See [LICENSE](LICENSE).
