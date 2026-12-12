package Oahu.App

import Goo
import System
import System.Collections.Generic

/// One complete set of "Deck" colour tokens (Maui docs/GOO_SPIKE.md §4.3;
/// see docs/GOO_MIGRATION.md).
/// Every text/background pair used by the views was contrast-checked.
data class Palette(
    Id string,
    Dark bool,
    HighContrast bool,
    Bg Color,
    Surface Color,
    Surface2 Color,
    RowAlt Color,
    Selection Color,
    Ink Color,
    Muted Color,
    Accent Color,
    OnAccent Color,
    Ok Color,
    Info Color,
    Warn Color,
    WarnText Color,
    OnWarn Color,
    AlertText Color,
    AlertFill Color,
    OnAlert Color,
    Line Color,
    LineStrong Color,
    Disabled Color,
    Field Color,
    Hover Color
)

enum ThemeChoice {
    Deck,
    Daylight,
    Unit01,
    Unit02,
    Mono
}

/// Fonts bundled in Fonts/ (all SIL OFL 1.1).
class Fonts {
    shared {
        const Display string = "Barlow Condensed"
        const Sans string = "IBM Plex Sans"
        const Mono string = "IBM Plex Mono"

        private var sources List[FontSource] = List[FontSource]()

        /// Register the bundled faces. Missing files fall back to system fonts.
        func Register() []FontSource {
            let dir = System.IO.Path.Combine(AppContext.BaseDirectory, "Fonts")
            Add(Display, System.IO.Path.Combine(dir, "BarlowCondensed-Medium.ttf"), 500, NoVariations())
            Add(Display, System.IO.Path.Combine(dir, "BarlowCondensed-SemiBold.ttf"), 600, NoVariations())
            let plex = System.IO.Path.Combine(dir, "IBMPlexSans-Variable.ttf")
            Add(Sans, plex, 400, []FontVariation{FontVariation("wght", 400.0F)})
            Add(Sans, plex, 500, []FontVariation{FontVariation("wght", 500.0F)})
            Add(Sans, plex, 600, []FontVariation{FontVariation("wght", 600.0F)})
            Add(Mono, System.IO.Path.Combine(dir, "IBMPlexMono-Regular.ttf"), 400, NoVariations())
            Add(Mono, System.IO.Path.Combine(dir, "IBMPlexMono-Medium.ttf"), 500, NoVariations())
            return sources.ToArray()
        }

        private func NoVariations() IReadOnlyList[FontVariation]? -> nil

        private func Add(family string, path string, weight int32, variations IReadOnlyList[FontVariation]?) {
            if !System.IO.File.Exists(path) {
                Console.Error.WriteLine("Font missing: " + path)
                return
            }
            let source = FontSource.FromPath(family, path, weight, false, 0u, variations)
            source.Register()
            sources.Add(source)
        }
    }
}

/// The accent: the one token to change to re-tint Oahu. Each theme needs its
/// own shade (a light ground needs a darker accent to keep 4.5:1 text
/// contrast). Frames and the selected-row fill are derived from it.
class Accents {
    shared {
        /// Deck (dark): amber on near-black, 7.69:1.
        let Deck Color = Color.Hex(0xF08724)
        /// Daylight (light): burnt orange on warm paper, 4.93:1.
        let Daylight Color = Color.Hex(0xA8510A)
        /// High-contrast variants.
        let DeckHighContrast Color = Color.Hex(0xFFB020)
        let DaylightHighContrast Color = Color.Hex(0x8A3B00)
    }
}

class Palettes {
    shared {
        // Maui's defaults, for the derived tokens below.
        private let defaultDeckAccent Color = Color.Hex(0xF08724)
        private let defaultDaylightAccent Color = Color.Hex(0xA8510A)

        /// A token mixed from the accent. With the default accent it is
        /// exactly Maui's hand-tuned value; otherwise the accent is blended
        /// into the ground by `amount`.
        private func FromAccent(accent Color, defaultAccent Color, tuned Color, ground Color, amount float64) Color {
            if accent.ToRgba32() == defaultAccent.ToRgba32() {
                return tuned
            }
            return Color.Lerp(ground, accent, amount)
        }

        func Deck(highContrast bool) Palette {
            if highContrast {
                return Palette(
                    "deck-hc", true, true,
                    Color.Hex(0x000000), Color.Hex(0x000000), Color.Hex(0x0D0D0D), Color.Hex(0x000000),
                    Color.Hex(0x3A2400),
                    Color.Hex(0xFFFFFF), Color.Hex(0xE6E6E6),
                    Accents.DeckHighContrast, Color.Hex(0x000000),
                    Color.Hex(0x6CF5AA), Color.Hex(0x8CC0FF),
                    Color.Hex(0xFFD84A), Color.Hex(0xFFD84A), Color.Hex(0x000000),
                    Color.Hex(0xFF7A70), Color.Hex(0xD0241D), Color.Hex(0xFFFFFF),
                    Color.Hex(0xFFFFFF), Color.Hex(0xFFFFFF),
                    Color.Hex(0x9A9A9A), Color.Hex(0x000000), Color.Hex(0x1A1A1A))
            }
            return Palette(
                "deck", true, false,
                Color.Hex(0x0A0B0C), Color.Hex(0x111315), Color.Hex(0x181B1E), Color.Hex(0x14171A),
                FromAccent(Accents.Deck, defaultDeckAccent, Color.Hex(0x2A1D10), Color.Hex(0x0A0B0C), 0.14),
                Color.Hex(0xECE6DC), Color.Hex(0xA9A29A),
                Accents.Deck, Color.Hex(0x0A0B0C),
                Color.Hex(0x5EE39B), Color.Hex(0x6AA8FF),
                Color.Hex(0xF5C542), Color.Hex(0xF5C542), Color.Hex(0x0A0B0C),
                Color.Hex(0xFF5A4F), Color.Hex(0xC8201A), Color.Hex(0xFFFFFF),
                Color.Rgba(255, 255, 255, 31), FromAccent(Accents.Deck, defaultDeckAccent, Color.Hex(0x93531A), Color.Hex(0x0A0B0C), 0.6),
                Color.Hex(0x6E675F), Color.Hex(0x0D0F10), Color.Hex(0x1E2226))
        }

        func Daylight(highContrast bool) Palette {
            if highContrast {
                return Palette(
                    "daylight-hc", false, true,
                    Color.Hex(0xFFFFFF), Color.Hex(0xFFFFFF), Color.Hex(0xF0F0F0), Color.Hex(0xFFFFFF),
                    Color.Hex(0xFFE2C2),
                    Color.Hex(0x000000), Color.Hex(0x1F1F1F),
                    Accents.DaylightHighContrast, Color.Hex(0xFFFFFF),
                    Color.Hex(0x0B5A33), Color.Hex(0x0B47A1),
                    Color.Hex(0xF5C542), Color.Hex(0x5C3D00), Color.Hex(0x000000),
                    Color.Hex(0x9A0E0A), Color.Hex(0x9A0E0A), Color.Hex(0xFFFFFF),
                    Color.Hex(0x000000), Color.Hex(0x000000),
                    Color.Hex(0x6B6B6B), Color.Hex(0xFFFFFF), Color.Hex(0xE8E8E8))
            }
            return Palette(
                "daylight", false, false,
                Color.Hex(0xF6F3EE), Color.Hex(0xFBF9F5), Color.Hex(0xEFEAE2), Color.Hex(0xF3EFE8),
                FromAccent(Accents.Daylight, defaultDaylightAccent, Color.Hex(0xF3E3D1), Color.Hex(0xF6F3EE), 0.12),
                Color.Hex(0x1A1714), Color.Hex(0x5C554D),
                Accents.Daylight, Color.Hex(0xFFFFFF),
                Color.Hex(0x1D7A4A), Color.Hex(0x1F5FBF),
                Color.Hex(0xF5C542), Color.Hex(0x8A5A00), Color.Hex(0x1A1714),
                Color.Hex(0xB3140F), Color.Hex(0xB3140F), Color.Hex(0xFFFFFF),
                Color.Rgba(0, 0, 0, 31), FromAccent(Accents.Daylight, defaultDaylightAccent, Color.Hex(0xA9763F), Color.Hex(0xF6F3EE), 0.7),
                Color.Hex(0x9A938B), Color.Hex(0xFFFFFF), Color.Hex(0xEAE4DA))
        }

        /// Eva Unit-01: deep obsidian-violet ground, electric violet accent, acid-mint nominal.
        func Unit01(highContrast bool) Palette {
            if highContrast {
                return Palette(
                    "unit01-hc", true, true,
                    Color.Hex(0x000000), Color.Hex(0x000000), Color.Hex(0x0D0D0D), Color.Hex(0x000000),
                    Color.Hex(0x2B1452),
                    Color.Hex(0xFFFFFF), Color.Hex(0xE6E6E6),
                    Color.Hex(0xC299FF), Color.Hex(0x000000),
                    Color.Hex(0x6CF5AA), Color.Hex(0x8CC0FF),
                    Color.Hex(0xFFD84A), Color.Hex(0xFFD84A), Color.Hex(0x000000),
                    Color.Hex(0xFF7A8F), Color.Hex(0xD02442), Color.Hex(0xFFFFFF),
                    Color.Hex(0xFFFFFF), Color.Hex(0xFFFFFF),
                    Color.Hex(0x9A9A9A), Color.Hex(0x000000), Color.Hex(0x1A1A1A))
            }
            return Palette(
                "unit01", true, false,
                Color.Hex(0x09080F), Color.Hex(0x110F1B), Color.Hex(0x191627), Color.Hex(0x141220),
                Color.Hex(0x22183A),
                Color.Hex(0xEFEAF8), Color.Hex(0xA69EC0),
                Color.Hex(0xA970FF), Color.Hex(0x09080F),
                Color.Hex(0x5EF09E), Color.Hex(0x78B4FF),
                Color.Hex(0xF5C542), Color.Hex(0xF5C542), Color.Hex(0x09080F),
                Color.Hex(0xFF647C), Color.Hex(0xC82038), Color.Hex(0xFFFFFF),
                Color.Rgba(255, 255, 255, 31), Color.Hex(0x6A48A8),
                Color.Hex(0x6D6682), Color.Hex(0x0D0B14), Color.Hex(0x211D32))
        }

        /// Eva Unit-02: warm obsidian ground, vermilion accent, gold-amber secondary.
        func Unit02(highContrast bool) Palette {
            if highContrast {
                return Palette(
                    "unit02-hc", true, true,
                    Color.Hex(0x000000), Color.Hex(0x000000), Color.Hex(0x0D0D0D), Color.Hex(0x000000),
                    Color.Hex(0x42140D),
                    Color.Hex(0xFFFFFF), Color.Hex(0xE6E6E6),
                    Color.Hex(0xFF7A66), Color.Hex(0x000000),
                    Color.Hex(0x6CF5AA), Color.Hex(0xFFD84A),
                    Color.Hex(0xFFD84A), Color.Hex(0xFFD84A), Color.Hex(0x000000),
                    Color.Hex(0xFF7A70), Color.Hex(0xD0241D), Color.Hex(0xFFFFFF),
                    Color.Hex(0xFFFFFF), Color.Hex(0xFFFFFF),
                    Color.Hex(0x9A9A9A), Color.Hex(0x000000), Color.Hex(0x1A1A1A))
            }
            return Palette(
                "unit02", true, false,
                Color.Hex(0x0D0808), Color.Hex(0x161010), Color.Hex(0x201616), Color.Hex(0x1A1212),
                Color.Hex(0x331614),
                Color.Hex(0xF4EAE6), Color.Hex(0xB5A19C),
                Color.Hex(0xF25438), Color.Hex(0x0D0808),
                Color.Hex(0x5EE39B), Color.Hex(0xF5B842),
                Color.Hex(0xF5C542), Color.Hex(0xF5C542), Color.Hex(0x0D0808),
                Color.Hex(0xFF6B5E), Color.Hex(0xC8201A), Color.Hex(0xFFFFFF),
                Color.Rgba(255, 255, 255, 31), Color.Hex(0x9A3828),
                Color.Hex(0x7A6965), Color.Hex(0x110B0B), Color.Hex(0x281B1B))
        }

        /// Zero-hue tactical greyscale (MAGI Mono): state conveyed by icon, border weight, and text.
        func Mono(highContrast bool) Palette {
            if highContrast {
                return Palette(
                    "mono-hc", true, true,
                    Color.Hex(0x000000), Color.Hex(0x000000), Color.Hex(0x0D0D0D), Color.Hex(0x000000),
                    Color.Hex(0x2C2C2C),
                    Color.Hex(0xFFFFFF), Color.Hex(0xE6E6E6),
                    Color.Hex(0xFFFFFF), Color.Hex(0x000000),
                    Color.Hex(0xFFFFFF), Color.Hex(0xDCDCDC),
                    Color.Hex(0xFFFFFF), Color.Hex(0xFFFFFF), Color.Hex(0x000000),
                    Color.Hex(0xFFFFFF), Color.Hex(0x404040), Color.Hex(0xFFFFFF),
                    Color.Hex(0xFFFFFF), Color.Hex(0xFFFFFF),
                    Color.Hex(0x9A9A9A), Color.Hex(0x000000), Color.Hex(0x1C1C1C))
            }
            return Palette(
                "mono", true, false,
                Color.Hex(0x080808), Color.Hex(0x111111), Color.Hex(0x1A1A1A), Color.Hex(0x141414),
                Color.Hex(0x262626),
                Color.Hex(0xF0F0F0), Color.Hex(0xA0A0A0),
                Color.Hex(0xEAEAEA), Color.Hex(0x080808),
                Color.Hex(0xD8D8D8), Color.Hex(0xBDBDBD),
                Color.Hex(0xE0E0E0), Color.Hex(0xE0E0E0), Color.Hex(0x080808),
                Color.Hex(0xFFFFFF), Color.Hex(0x383838), Color.Hex(0xFFFFFF),
                Color.Rgba(255, 255, 255, 31), Color.Hex(0x6E6E6E),
                Color.Hex(0x666666), Color.Hex(0x0C0C0C), Color.Hex(0x222222))
        }

        func For(choice ThemeChoice, highContrast bool) Palette {
            return switch choice {
                case ThemeChoice.Daylight: Daylight(highContrast)
                case ThemeChoice.Unit01: Unit01(highContrast)
                case ThemeChoice.Unit02: Unit02(highContrast)
                case ThemeChoice.Mono: Mono(highContrast)
                default: Deck(highContrast)
            }
        }

        func ParseTheme(name string?) ThemeChoice? {
            guard let n = name else {
                return nil
            }
            return switch n.Trim().ToLowerInvariant() {
                case "deck": ThemeChoice.Deck
                case "daylight": ThemeChoice.Daylight
                case "unit01": ThemeChoice.Unit01
                case "unit02": ThemeChoice.Unit02
                case "mono": ThemeChoice.Mono
                default: nil
            }
        }

        func ThemeId(choice ThemeChoice) string {
            return switch choice {
                case ThemeChoice.Daylight: "daylight"
                case ThemeChoice.Unit01: "unit01"
                case ThemeChoice.Unit02: "unit02"
                case ThemeChoice.Mono: "mono"
                default: "deck"
            }
        }

        func ThemeLabel(choice ThemeChoice) string {
            return switch choice {
                case ThemeChoice.Daylight: "Daylight"
                case ThemeChoice.Unit01: "Unit-01"
                case ThemeChoice.Unit02: "Unit-02"
                case ThemeChoice.Mono: "Mono"
                default: "Deck"
            }
        }

        /// Build the Goo theme: core element defaults plus the Goo.Widgets token set,
        /// so DataGrid, TextField, Checkbox and Dialog pick up the Deck look.
        func BuildTheme(p Palette, fonts []FontSource) Theme {
            let theme = Theme{
                BackgroundColor: p.Bg,
                Color: p.Ink,
                FontFamily: Fonts.Sans,
                FontSize: 14.0,
                FrameTheme: if p.Dark { SystemTheme.Dark } else { SystemTheme.Light },
                Fonts: fonts,
                Portal: Style{Scrim: Color.Rgba(0, 0, 0, if p.Dark { 160 } else { 90 })},
            }
            let border = if p.HighContrast { 2.0 } else { 1.0 }
            let _ = theme
                .SetColor("canvas", p.Bg)
                .SetColor("panel", p.Surface)
                .SetColor("raised", p.Surface2)
                .SetColor("overlay", p.Surface2)
                .SetColor("field", p.Field)
                .SetColor("sunken", p.Surface2)
                .SetColor("hover", p.Hover)
                .SetColor("row-hover", p.Hover)
                .SetColor("pressed", p.Hover)
                .SetColor("active", p.Selection)
                .SetColor("border", p.Line)
                .SetColor("input-border", p.LineStrong)
                .SetColor("text", p.Ink)
                .SetColor("muted-text", p.Muted)
                .SetColor("disabled-text", p.Disabled)
                .SetColor("accent", p.Accent)
                .SetColor("on-accent", p.OnAccent)
                .SetColor("accent-hover", p.Accent)
                .SetColor("accent-pressed", p.Accent)
                .SetColor("focus", p.Accent)
                .SetColor("link", p.Info)
                .SetColor("info", p.Info)
                .SetColor("info-fill", p.Surface2)
                .SetColor("success", p.Ok)
                .SetColor("success-fill", p.Surface2)
                .SetColor("warning", p.WarnText)
                .SetColor("warning-fill", p.Surface2)
                .SetColor("danger", p.AlertText)
                .SetColor("danger-fill", p.AlertFill)
                .SetColor("danger-quiet", p.Surface2)
                .SetMetric("control-radius", 0.0)
                .SetMetric("panel-radius", 0.0)
                .SetMetric("border-width", border)
                .SetMetric("focus-ring-width", 2.0)
                .SetMetric("focus-ring-offset", 2.0)
                .SetMetric("font-size", 14.0)
                .SetMetric("caption-font-size", 12.0)
                .SetMetric("control-height", 32.0)
                .SetMetric("transition-ms", 120.0)
                .SetClass("primary", Style{BackgroundColor: p.Accent, Color: p.OnAccent, BorderColor: p.Accent})
                .SetClass("danger", Style{BackgroundColor: p.AlertFill, Color: p.OnAlert, BorderColor: p.AlertFill})
                // Every selectable row reserves the accent bar's width, so selecting a
                // row doesn't shift its content (Goo.Widgets tags rows "row selected").
                .SetClass("row", Style{BorderStartWidth: 3.0, BorderStartColor: Color.Transparent})
                // Selected rows: fill plus a 3 px accent bar (never fill alone).
                .SetClass("selected", Style{
                    BackgroundColor: p.Selection,
                    BorderStartWidth: 3.0,
                    BorderStartColor: p.Accent,
                })
            return theme
        }
    }
}
