export const preferenceKey = "shokax-reader-v1";
export const progressKey = (postId: string) => `${preferenceKey}:progress:${postId}`;

export const options = {
  size: { "": "默认", "0.875rem": "小", "1.125rem": "大", "1.25rem": "特大", "1.5rem": "超大" },
  spacing: { "": "默认", "1.6": "紧凑", "1.8": "适中", "2.4": "宽松" },
  width: { "": "自适应", "34rem": "窄", "42rem": "适中", "54rem": "宽" },
};

export function readPreferences(raw: string | null) {
  const defaults = { focus: false, size: "", spacing: "", width: "" };
  if (!raw) return defaults;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return defaults;
    const setting = (key: keyof typeof options) => {
      const item: unknown = Reflect.get(value, key);
      return typeof item === "string" && Object.hasOwn(options[key], item) ? item : "";
    };
    return {
      focus: "focus" in value && value.focus === true,
      size: setting("size"),
      spacing: setting("spacing"),
      width: setting("width"),
    };
  } catch {
    return defaults;
  }
}

// 不存在表示未授权记录，0 表示已开启但没有未读完的位置。
export function readProgress(raw: string | null) {
  const ratio = Number(raw);
  return String(ratio) === raw && ratio >= 0 && ratio < 1 ? ratio : null;
}

// 只计正文可滚动的部分。尚未进入正文时不覆盖上次进度，读完后清除续读点。
export function readingProgress(top: number, height: number, viewport: number) {
  const range = height - viewport;
  if (range <= 0 || top >= 0) return null;
  return -top >= range - 1 ? 0 : -top / range;
}
