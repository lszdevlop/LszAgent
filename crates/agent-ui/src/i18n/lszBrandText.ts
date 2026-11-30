import { LSZ_APP_NAME } from "../lib/custom/lszCustomization";

/**
 * LszAgent customization: upstream UI text says "LiveAgent". Show the LszAgent
 * name instead, except where "LiveAgent" names something real that keeps its
 * upstream name: the LiveAgent browser extension and the "LiveAgent" data
 * folder created on disk.
 */
const UPSTREAM_NAME = /LiveAgent(?!\s?(?:浏览器扩展|browser extension|文件夹|folder))/g;

export function lszBrandText(text: string): string {
  return text.includes("LiveAgent") ? text.replace(UPSTREAM_NAME, LSZ_APP_NAME) : text;
}

export function lszBrandTable(table: Record<string, string>): Record<string, string> {
  for (const [key, value] of Object.entries(table)) table[key] = lszBrandText(value);
  return table;
}
