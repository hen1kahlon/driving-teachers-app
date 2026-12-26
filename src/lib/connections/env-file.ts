/** Sets one line of a settings file and leaves every other line as it is. */
export function withSetting(text: string, name: string, value: string): string {
  if (!/^[A-Z][A-Z0-9_]*$/.test(name) || /[\r\n]/.test(value)) throw new Error("bad_setting");
  const line = `${name}=${/[\s#"'`\\$]/.test(value) ? `'${value.replace(/'/g, "")}'` : value}`;
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith(`${name}=`));
  if (at >= 0) lines[at] = line;
  else lines.splice(lines.at(-1) === "" ? lines.length - 1 : lines.length, 0, line);
  return lines.join("\n");
}
