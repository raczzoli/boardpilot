# Linux packages

BoardPilot provides native x64 packages for Ubuntu and Fedora. They install
the application, its dependencies, a launcher, and the BoardPilot icon.

| Distribution | Package | Architecture |
| --- | --- | --- |
| Ubuntu 24.04 LTS | DEB | amd64 (Intel/AMD x64) |
| Ubuntu 26.04 LTS | The same DEB | amd64 (Intel/AMD x64) |
| Fedora 45 | RPM | x86_64 (Intel/AMD x64) |

ARM64 and other distributions are not part of this validation scope.

## Download and install

Open a successful [Linux packages workflow run](https://github.com/raczzoli/boardpilot/actions/workflows/linux.yml)
and download the `boardpilot-linux-x64` artifact. Extract the ZIP before installing.
GitHub may require you to sign in to download workflow artifacts; they are retained
for 30 days. These builds are separate from the published Windows release.

The artifact contains a DEB, an RPM, and `SHA256SUMS-linux-x64.txt`. In the extracted
directory, verify the checksums:

```bash
sha256sum --check SHA256SUMS-linux-x64.txt
```

Install the DEB on Ubuntu 24.04 or 26.04:

```bash
sudo apt install ./BoardPilot-*-linux-*.deb
```

Install the RPM on Fedora 45:

```bash
sudo dnf install ./BoardPilot-*-linux-*.rpm
```

Keep only the version you want to install in the extracted directory. The package
manager resolves system dependencies; the application runs offline after installation.
Launch **BoardPilot** from the application menu or run `boardpilot` as your normal
desktop user. The packages are not cryptographically signed; checksums verify the
downloaded bytes against the accompanying checksum file.

On Ubuntu, the package includes an application-specific AppArmor profile for
Chromium's sandbox. There is no need to disable AppArmor or the sandbox globally.

## Local data and removal

Settings, notes, PDF associations, and the library stay in
`${XDG_CONFIG_HOME:-$HOME/.config}/R89 BoardView`, preserving the application's
existing profile identity. Original boardviews and schematics are not modified.

Remove the application with `sudo apt remove boardpilot` on Ubuntu or
`sudo dnf remove boardpilot` on Fedora. Removing the package preserves your
profile and repair records. Back up the profile while BoardPilot is closed.

## Build from source

Use Node.js 24 LTS on x64 Linux. The GitHub workflow is the complete build recipe.
For a local build on Ubuntu 24.04 or 26.04, install the following tools:

```bash
sudo apt install rpm libarchive-tools libopenjp2-tools libgtk-3-0t64 libnss3 libasound2t64 libgbm1
npm ci
npm run setup:electron
npm run package:linux
```

The output is written to `release/`. Icon generation launches Electron, so a
graphical session is required. On Ubuntu with restricted user namespaces, the
unpackaged Electron executable also needs an application-specific AppArmor
profile: use the **Allow the icon renderer to use Chromium's sandbox** step in
the workflow with your checkout's absolute path. The workflow uses Xvfb on
machines without a display and leaves the system-wide namespace policy intact.

## Validation scope

The [Linux workflow](../.github/workflows/linux.yml) builds both packages on
Ubuntu 24.04, then installs and tests the same DEB on Ubuntu 24.04 and 26.04.
It also installs and tests the RPM in a Fedora 45 container as a non-root user.
The existing desktop suite exercises real board imports, WebGL2 and Canvas2D,
pin selection, connection guides, PDF rendering, and repair-note and linked-file
persistence across restart.
Both package formats also undergo launcher validation and removal checks.

The automated checks use Xvfb and explicitly enable software WebGL for testing
both rendering paths without a GPU. Chromium's sandbox remains enabled. These
test flags are not added to the installed application or its launcher.
The checks do not establish full GNOME/KDE desktop,
Wayland, GPU-driver, or Fedora SELinux compatibility. A Fedora container shares
the host kernel and does not replace testing on a Fedora desktop. Private-corpus
checks and upgrades from a previous Windows executable are skipped on Linux.

Validation completed on December 11, 2026:

- 341 unit/format tests passed; four checks requiring external fixtures were skipped.
- All 16 applicable desktop tests passed on each of Ubuntu 24.04, Ubuntu 26.04,
  and Fedora 45. Seven private-corpus or previous-Windows-release checks were
  skipped on each system.
- Package installation, desktop-entry validation, and removal passed on all
  three systems. Downloaded DEB and RPM files matched their SHA-256 checksums.
- The Windows validation workflow also passed.

Results and the package artifact are available in the
[validated Linux workflow run](https://github.com/raczzoli/boardpilot/actions/runs/48848098451),
built from commit `bbae1c473fa0c54d6efe7f468f102a8babc419eb`.
