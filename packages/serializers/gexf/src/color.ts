export interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

export function hexToRgb(color: string): RgbColor | undefined {
  const hex = color.trim();
  const short = /^#([\da-fA-F]{3})$/.exec(hex);
  if (short?.[1] !== undefined) {
    const [red, green, blue] = short[1].split('');
    return {
      r: Number.parseInt(`${red}${red}`, 16),
      g: Number.parseInt(`${green}${green}`, 16),
      b: Number.parseInt(`${blue}${blue}`, 16),
    };
  }
  const full = /^#([\da-fA-F]{6})$/.exec(hex);
  if (full?.[1] === undefined) {
    return undefined;
  }
  return {
    r: Number.parseInt(full[1].slice(0, 2), 16),
    g: Number.parseInt(full[1].slice(2, 4), 16),
    b: Number.parseInt(full[1].slice(4, 6), 16),
  };
}

export function rgbToHex(color: RgbColor): string {
  const toHex = (value: number): string =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(color.r)}${toHex(color.g)}${toHex(color.b)}`;
}
