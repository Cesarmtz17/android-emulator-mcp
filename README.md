# Android Emulator MCP Server

MCP server that lets Claude (or any MCP client) fully control an Android emulator. Claude can see the screen, tap, swipe, type, install apps, and interact with **real Android applications**.

Works with apps built with **React Native, Expo, Flutter, Kotlin, Java** — any Android APK.

## What Claude can do

- Start/stop Android emulators
- Install APK files (`adb install`)
- Take screenshots and **see what's on screen**
- Tap, swipe, long press at any coordinates
- Type text, press buttons (home, back, enter, volume)
- Launch apps by package name
- Run arbitrary adb shell commands

## Requirements

- **Windows / macOS / Linux**
- **Node.js** 18+
- **Android SDK** with:
  - `adb` in PATH (comes with Android Studio)
  - `emulator` in PATH
  - At least one AVD (Android Virtual Device) created

## Installation

```bash
git clone https://github.com/Cesarmtz17/android-emulator-mcp.git
cd android-emulator-mcp
npm install
```

## Setup

Add to your Claude Code settings (`~/.claude/settings.json`):

```json
{
  "mcpServers": {
    "android": {
      "command": "node",
      "args": ["/absolute/path/to/android-emulator-mcp/index.js"]
    }
  }
}
```

For Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "android": {
      "command": "node",
      "args": ["C:\\path\\to\\android-emulator-mcp\\index.js"]
    }
  }
}
```

## Tools (14 tools)

| Tool | Description |
|------|-------------|
| `list_emulators` | List available AVDs and running devices |
| `start_emulator(avd_name)` | Start an emulator and wait until booted |
| `install_app(apk_path)` | Install an APK (works with debug builds from Expo/RN/Flutter) |
| `launch_app(package_name)` | Launch an app by package name |
| `list_apps(filter?)` | List installed third-party apps |
| `take_screenshot` | Capture screen as base64 PNG — Claude sees the image |
| `tap(x, y)` | Tap at coordinates |
| `long_press(x, y, duration_ms?)` | Long press |
| `swipe(x1, y1, x2, y2, duration_ms?)` | Swipe gesture |
| `type_text(text)` | Type text into focused field |
| `key_event(keycode)` | Send any Android keycode |
| `press_button(button)` | Press home/back/recents/power/volume/enter |
| `get_screen_info` | Get screen resolution and density |
| `adb_shell(command)` | Run any adb shell command |

## Usage with Expo / React Native

```bash
# Build your Expo app
npx expo run:android

# Or build APK
eas build --platform android --profile preview

# Then tell Claude:
# "Install my app from ./android/app/build/outputs/apk/debug/app-debug.apk and test the login flow"
```

## Example conversation

> **You:** Start the Pixel 7 emulator and install my app
>
> **Claude:** *calls start_emulator("Pixel_7_API_35")*
> Emulator booted. Now installing your app...
> *calls install_app("./app-debug.apk")*
> App installed. Launching...
> *calls launch_app("com.yourapp")*
> *calls take_screenshot*
> I can see the login screen. There's an email field and a password field with a "Sign In" button.
>
> **You:** Test the login with test@example.com
>
> **Claude:** *taps email field, types email, taps password field, types password, taps Sign In*
> *calls take_screenshot*
> Login successful! I can see the home screen with...

## How it works

```
Claude <-> MCP Server (Node.js) <-> adb <-> Android Emulator
```

All automation goes through `adb` (Android Debug Bridge) — the official Android debugging tool. No hacks, no Win32 workarounds, 100% reliable.

## License

MIT
