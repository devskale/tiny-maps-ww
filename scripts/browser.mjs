// Chromium for the render scripts (previews, icons, posters, screenshots), always with its sandbox on.
//   CHROMIUM       path of the browser to use (default: the one Playwright installed)
//   CHROMIUM_ARGS  extra flags, separated by spaces; "{port}" is repeated for every local port the script serves
export function launch(chromium, ports = []) {
  const extra = (process.env.CHROMIUM_ARGS || "").split(" ").filter(Boolean)
    .flatMap((a) => (a.includes("{port}") ? ports.map((p) => a.replace("{port}", p)) : [a]));
  return chromium.launch({ executablePath: process.env.CHROMIUM || undefined, chromiumSandbox: true, headless: true,
    args: [...extra, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
}
