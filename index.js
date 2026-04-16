import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exec = promisify(execFile);

async function adb(...args) {
  const { stdout, stderr } = await exec("adb", args, { timeout: 30000 });
  return stdout.trim();
}

async function emulatorCmd(...args) {
  const { stdout } = await exec("emulator", args, { timeout: 10000 });
  return stdout.trim();
}

const server = new McpServer({
  name: "android-emulator",
  version: "1.0.0",
});

// --- List available emulators ---
server.tool(
  "list_emulators",
  "List available Android Virtual Devices (AVDs) and running emulator instances",
  {},
  async () => {
    const avds = await emulatorCmd("-list-avds");
    let running = "";
    try { running = await adb("devices"); } catch {}
    const text = `Available AVDs:\n${avds}\n\nConnected devices:\n${running}`;
    return { content: [{ type: "text", text }] };
  }
);

// --- Start emulator ---
server.tool(
  "start_emulator",
  "Start an Android emulator by AVD name. Returns when the device is booted and ready.",
  {
    avd_name: z.string().describe("AVD name from list_emulators (e.g. 'Pixel_7_API_35')"),
  },
  async ({ avd_name }) => {
    // Launch emulator in background
    const child = execFile("emulator", ["-avd", avd_name, "-no-snapshot-load"], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();

    // Wait for device to boot (up to 120 seconds)
    const start = Date.now();
    while (Date.now() - start < 120000) {
      try {
        const prop = await adb("shell", "getprop", "sys.boot_completed");
        if (prop.trim() === "1") {
          const model = await adb("shell", "getprop", "ro.product.model");
          const sdk = await adb("shell", "getprop", "ro.build.version.sdk");
          return {
            content: [{
              type: "text",
              text: JSON.stringify({ status: "booted", avd: avd_name, model, api_level: sdk }),
            }],
          };
        }
      } catch {}
      await new Promise(r => setTimeout(r, 3000));
    }
    return { content: [{ type: "text", text: JSON.stringify({ status: "timeout", avd: avd_name }) }] };
  }
);

// --- Install APK ---
server.tool(
  "install_app",
  "Install an APK file on the running emulator. Works with debug APKs from Expo, React Native, Flutter, or any Android app.",
  {
    apk_path: z.string().describe("Absolute path to the .apk file"),
  },
  async ({ apk_path }) => {
    const result = await adb("install", "-r", "-t", apk_path);
    return { content: [{ type: "text", text: result }] };
  }
);

// --- Launch app ---
server.tool(
  "launch_app",
  "Launch an installed app by package name (e.g. 'com.example.myapp')",
  {
    package_name: z.string().describe("Android package name (e.g. 'com.example.myapp')"),
  },
  async ({ package_name }) => {
    // Find the main activity
    const dump = await adb("shell", "cmd", "package", "resolve-activity", "--brief", package_name);
    const lines = dump.split("\n").map(l => l.trim()).filter(Boolean);
    const activity = lines[lines.length - 1];
    await adb("shell", "am", "start", "-n", activity);
    return { content: [{ type: "text", text: JSON.stringify({ status: "launched", activity }) }] };
  }
);

// --- List installed packages ---
server.tool(
  "list_apps",
  "List installed apps on the emulator. Use filter to search by name.",
  {
    filter: z.string().optional().describe("Optional filter string to match package names"),
  },
  async ({ filter }) => {
    let packages = await adb("shell", "pm", "list", "packages", "-3");
    if (filter) {
      packages = packages.split("\n").filter(l => l.toLowerCase().includes(filter.toLowerCase())).join("\n");
    }
    return { content: [{ type: "text", text: packages || "No matching packages found" }] };
  }
);

// --- Screenshot ---
server.tool(
  "take_screenshot",
  "Capture a screenshot of the Android emulator screen. Returns the image as base64 PNG.",
  {},
  async () => {
    const tmp = await mkdtemp(join(tmpdir(), "android-mcp-"));
    const localPath = join(tmp, "screenshot.png");
    // Use exec-out for reliable cross-platform screenshot capture
    const { stdout: imgData } = await exec("adb", ["exec-out", "screencap", "-p"], {
      timeout: 15000,
      encoding: "buffer",
      maxBuffer: 20 * 1024 * 1024,
    });
    const { writeFile } = await import("node:fs/promises");
    await writeFile(localPath, imgData);
    const data = imgData;
    return {
      content: [{
        type: "image",
        data: data.toString("base64"),
        mimeType: "image/png",
      }],
    };
  }
);

// --- Tap ---
server.tool(
  "tap",
  "Tap at coordinates (x, y) on the emulator screen",
  {
    x: z.number().describe("X coordinate"),
    y: z.number().describe("Y coordinate"),
  },
  async ({ x, y }) => {
    await adb("shell", "input", "tap", String(x), String(y));
    return { content: [{ type: "text", text: JSON.stringify({ action: "tap", x, y }) }] };
  }
);

// --- Long press ---
server.tool(
  "long_press",
  "Long press at coordinates (x, y) on the emulator screen",
  {
    x: z.number().describe("X coordinate"),
    y: z.number().describe("Y coordinate"),
    duration_ms: z.number().optional().describe("Duration in milliseconds (default 1000)"),
  },
  async ({ x, y, duration_ms }) => {
    const d = duration_ms || 1000;
    await adb("shell", "input", "swipe", String(x), String(y), String(x), String(y), String(d));
    return { content: [{ type: "text", text: JSON.stringify({ action: "long_press", x, y, duration_ms: d }) }] };
  }
);

// --- Swipe ---
server.tool(
  "swipe",
  "Swipe from (x1,y1) to (x2,y2) on the emulator screen",
  {
    x1: z.number(), y1: z.number(),
    x2: z.number(), y2: z.number(),
    duration_ms: z.number().optional().describe("Swipe duration in ms (default 300)"),
  },
  async ({ x1, y1, x2, y2, duration_ms }) => {
    const d = duration_ms || 300;
    await adb("shell", "input", "swipe", String(x1), String(y1), String(x2), String(y2), String(d));
    return { content: [{ type: "text", text: JSON.stringify({ action: "swipe", x1, y1, x2, y2 }) }] };
  }
);

// --- Type text ---
server.tool(
  "type_text",
  "Type text into the currently focused field. For special characters, use key_event instead.",
  { text: z.string().describe("Text to type (ASCII only for adb input text)") },
  async ({ text }) => {
    // adb input text needs spaces escaped
    const escaped = text.replace(/ /g, "%s").replace(/'/g, "\\'").replace(/"/g, '\\"');
    await adb("shell", "input", "text", escaped);
    return { content: [{ type: "text", text: JSON.stringify({ action: "type", text }) }] };
  }
);

// --- Key event ---
server.tool(
  "key_event",
  "Send a key event to the emulator (e.g. KEYCODE_HOME, KEYCODE_BACK, KEYCODE_ENTER, KEYCODE_VOLUME_UP)",
  {
    keycode: z.string().describe("Android keycode name (e.g. 'KEYCODE_HOME', 'KEYCODE_BACK', 'KEYCODE_ENTER')"),
  },
  async ({ keycode }) => {
    await adb("shell", "input", "keyevent", keycode);
    return { content: [{ type: "text", text: JSON.stringify({ action: "key_event", keycode }) }] };
  }
);

// --- Press common buttons (friendly aliases) ---
server.tool(
  "press_button",
  "Press a device button by friendly name",
  {
    button: z.enum(["home", "back", "recents", "power", "volume_up", "volume_down", "enter"]),
  },
  async ({ button }) => {
    const map = {
      home: "KEYCODE_HOME",
      back: "KEYCODE_BACK",
      recents: "KEYCODE_APP_SWITCH",
      power: "KEYCODE_POWER",
      volume_up: "KEYCODE_VOLUME_UP",
      volume_down: "KEYCODE_VOLUME_DOWN",
      enter: "KEYCODE_ENTER",
    };
    await adb("shell", "input", "keyevent", map[button]);
    return { content: [{ type: "text", text: JSON.stringify({ action: "press", button }) }] };
  }
);

// --- Get screen info ---
server.tool(
  "get_screen_info",
  "Get the emulator screen resolution and density",
  {},
  async () => {
    const size = await adb("shell", "wm", "size");
    const density = await adb("shell", "wm", "density");
    return { content: [{ type: "text", text: `${size}\n${density}` }] };
  }
);

// --- Shell command ---
server.tool(
  "adb_shell",
  "Run an arbitrary adb shell command on the emulator. Use for advanced operations.",
  { command: z.string().describe("Shell command to execute on the device") },
  async ({ command }) => {
    const result = await adb("shell", ...command.split(" "));
    return { content: [{ type: "text", text: result }] };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
