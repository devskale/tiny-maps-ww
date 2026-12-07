// Chromium for the render scripts (previews, icons, screenshots), always with its sandbox on.
//   BROWSER_GPU    off: software rendering even where the graphics card is available (see gpuArgs)
//   CHROMIUM       path of the browser to use (default: the one Playwright installed)
//   CHROMIUM_ARGS  extra flags, separated by spaces; "{port}" is repeated for every local port the script serves
// more: further launch options (the back/forward cache test: ignoreDefaultArgs, Playwright turns that cache off)
export function launch(chromium, ports = [], more = {}) {
  const extra = (process.env.CHROMIUM_ARGS || "").split(" ").filter(Boolean)
    .flatMap((a) => (a.includes("{port}") ? ports.map((p) => a.replace("{port}", p)) : [a]));
  return chromium.launch({ ...more, executablePath: process.env.CHROMIUM || undefined, chromiumSandbox: true, headless: true,
    args: [...extra, ...gpuArgs(extra)] });
}
// The graphics card when the browser is the sandboxed secure-chromium and the script serves local pages: its
// --secure-gpu passes only the card's render node into the sandbox and then lets the browser reach nothing but the
// shared local ports and the project's own data hosts (~/.config/secure-browser/gpu-allow.txt). BROWSER_GPU=off, or
// any other browser, renders in software as before (SwiftShader)
function gpuArgs(extra) {
  const secure = /secure-chromium$/.test(process.env.CHROMIUM || ""), local = extra.some((a) => a.startsWith("--secure-local-port="));
  if (secure && local && process.env.BROWSER_GPU !== "off")
    return ["--secure-gpu", "--use-angle=vulkan", "--enable-features=Vulkan", "--ignore-gpu-blocklist", "--enable-gpu"];
  return ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
}
