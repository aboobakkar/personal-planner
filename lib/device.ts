/** A short name for a browser, such as "Chrome on Windows". Only for people to recognise their own devices. */
export function describeDevice(userAgent: string | null): string {
  const ua = userAgent ?? "";
  const find = (names: [RegExp, string][]) => names.find(([pattern]) => pattern.test(ua))?.[1];
  // Most browsers also name others, so the order matters.
  const browser = find([[/Edg/, "Edge"], [/OPR\//, "Opera"], [/SamsungBrowser/, "Samsung Internet"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]]);
  const system = find([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X/, "Mac"], [/CrOS/, "Chromebook"], [/Linux/, "Linux"]]);
  return browser && system ? `${browser} on ${system}` : (browser ?? system ?? "Unknown device");
}
