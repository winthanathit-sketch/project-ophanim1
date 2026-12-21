/** The UI language from the `lang` cookie. Thai unless the user chose English. */
export function langFrom(value: string | undefined): "th" | "en" {
  return value === "en" ? "en" : "th";
}
