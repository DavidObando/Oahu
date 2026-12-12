package Oahu.App

import Goo
import Goo.Widgets
import System
import System.Collections.Generic
import System.Threading.Tasks

/// Status plate states (§4.3). Always rendered as icon + word, never colour alone.
enum PlateState {
    Nominal,
    Standby,
    Busy,
    Caution,
    Alert,
    Critical,
    Info
}

enum BtnKind {
    Primary,
    Secondary,
    Ghost,
    Danger
}

/// The Deck component kit: small pure functions returning Goo blobs.
class Ui {
    shared {
        /// Style transitions (ms); 0 under reduced motion and in snapshot mode.
        var TransitionMs float64 = 120.0

        /// Wraps a Task-returning handler so Goo tracks it (rebuild at await, errors to OnError).
        func Async(f Func[Task]) Callback -> Callback(f)

        func Icon(path VectorPath, size float64, color Color) Blob -> Shape{
            Path: path,
            Width: size,
            Height: size,
            FlexShrink: 0.0,
            Fit: ContentFit.Contain,
            Fill: Paint(color),
            FillRule: FillRule.EvenOdd,
            Accessibility: Accessibility{Hidden: true},
        }

        /// Chrome label: Barlow Condensed caps with tracking. Never used inside dense lists.
        func Caps(text string, color Color, size float64 = 13.0, weight float64 = 500.0) Text -> Text{
            Content: text,
            FontFamily: Fonts.Display,
            FontSize: size,
            FontWeight: weight,
            LetterSpacing: size * 0.08,
            TextTransform: TextTransform.Uppercase,
            Color: color,
            TextWrap: TextWrap.NoWrap,
        }

        func Display(text string, color Color, size float64 = 22.0) Text -> Text{
            Content: text,
            FontFamily: Fonts.Display,
            FontSize: size,
            FontWeight: 600.0,
            LetterSpacing: size * 0.04,
            LineHeight: 1.15,
            TextTransform: TextTransform.Uppercase,
            Color: color,
            TextWrap: TextWrap.NoWrap,
        }

        func Body(text string, color Color, size float64 = 14.0) Text -> Text{
            Content: text,
            FontSize: size,
            LineHeight: 1.4,
            Color: color,
            MinWidth: 0.0,
        }

        /// One-line text that ellipsizes instead of wrapping.
        func Line(text string, color Color, size float64 = 14.0, weight float64 = 400.0) Text -> Text{
            Content: text,
            FontSize: size,
            FontWeight: weight,
            Color: color,
            TextWrap: TextWrap.NoWrap,
            TextTrimming: TextTrimming.Ellipsis,
            MinWidth: 0.0,
        }

        func Mono(text string, color Color, size float64 = 13.0) Text -> Text{
            Content: text,
            FontFamily: Fonts.Mono,
            FontSize: size,
            Color: color,
            TextWrap: TextWrap.NoWrap,
            TextTrimming: TextTrimming.Ellipsis,
            MinWidth: 0.0,
        }

        /// Middle-ellipsize a path so both the volume and the file name stay visible.
        func MiddleEllipsis(text string, max int32) string {
            if text.Length <= max || max < 9 {
                return text
            }
            let head = (max - 1) / 2
            let tail = max - 1 - head
            return text.Substring(0, head) + "…" + text.Substring(text.Length - tail)
        }

        func PlateColor(p Palette, state PlateState) Color {
            return switch state {
                case PlateState.Nominal: p.Ok
                case PlateState.Busy: p.Accent
                case PlateState.Caution: p.WarnText
                case PlateState.Alert: p.AlertText
                case PlateState.Critical: p.OnAlert
                case PlateState.Info: p.Info
                default: p.Muted
            }
        }

        func PlateIcon(state PlateState) VectorPath {
            return switch state {
                case PlateState.Nominal: Icons.CheckCircle
                case PlateState.Busy: Icons.Busy
                case PlateState.Caution: Icons.Warning
                case PlateState.Alert: Icons.Error
                case PlateState.Critical: Icons.Error
                case PlateState.Info: Icons.Info
                default: Icons.Standby
            }
        }

        /// Rectangular status badge: icon + WORD (+ optional value).
        func Plate(p Palette, state PlateState, word string, value string? = nil) Blob {
            let fg = PlateColor(p, state)
            let filled = state == PlateState.Critical
            let row = Row{
                Gap: 6.0,
                AlignItems: AlignItems.Center,
                FlexShrink: 0.0,
                Padding: Edges(2.0, 8.0),
                Height: 24.0,
                BorderWidth: if p.HighContrast { 2.0 } else { 1.0 },
                BorderColor: if filled { p.AlertFill } else { fg },
                BackgroundColor: if filled { p.AlertFill } else { p.Surface },
                AccessibilityName: if let v = value { word + " " + v } else { word },
                Icon(PlateIcon(state), 13.0, fg),
                Caps(word, fg, 13.0, 600.0),
            }
            if let v = value {
                row.Add(Text{Content: v, FontFamily: Fonts.Mono, FontSize: 12.0, Color: if filled { p.OnAlert } else { p.Ink }, TextWrap: TextWrap.NoWrap})
            }
            return row
        }

        /// Label (caps 12, muted) over a value (Plex Mono 15).
        func Readout(p Palette, label string, value string, mono bool = true) Blob {
            let shown = if value.Length == 0 { "—" } else { value }
            return Column{
                Gap: 2.0,
                MinWidth: 0.0,
                Caps(label, p.Muted, 12.0),
                if mono {
                    Text{Content: shown, FontFamily: Fonts.Mono, FontSize: 15.0, Color: p.Ink, TextWrap: TextWrap.NoWrap, TextTrimming: TextTrimming.Ellipsis, MinWidth: 0.0}
                } else {
                    Text{Content: shown, FontSize: 14.0, LineHeight: 1.4, Color: p.Ink, MinWidth: 0.0}
                },
            }
        }

        /// Square button. Labels are chrome, so they use caps.
        func Btn(p Palette, label string, onClick Callback, kind BtnKind = BtnKind.Secondary, disabled bool = false, icon VectorPath? = nil, key string? = nil) Blob {
            let bg = switch kind {
                case BtnKind.Primary: p.Accent
                case BtnKind.Danger: p.AlertFill
                default: Color.Transparent
            }
            let fg = switch kind {
                case BtnKind.Primary: p.OnAccent
                case BtnKind.Danger: p.OnAlert
                case BtnKind.Ghost: p.Ink
                default: p.Ink
            }
            let border = switch kind {
                case BtnKind.Primary: p.Accent
                case BtnKind.Danger: p.AlertFill
                case BtnKind.Ghost: Color.Transparent
                default: p.LineStrong
            }
            let content = Row{
                Gap: 6.0,
                AlignItems: AlignItems.Center,
                JustifyContent: JustifyContent.Center,
            }
            if let ic = icon {
                content.Add(Icon(ic, 15.0, if disabled { p.Disabled } else { fg }))
            }
            content.Add(Caps(label, if disabled { p.Disabled } else { fg }, 14.0, 600.0))
            return Button{
                Key: key,
                OnClick: onClick,
                Disabled: disabled,
                Height: 32.0,
                Padding: Edges(0.0, 12.0),
                FlexShrink: 0.0,
                BackgroundColor: if disabled && kind != BtnKind.Ghost { Color.Transparent } else { bg },
                BorderWidth: if p.HighContrast { 2.0 } else { 1.0 },
                BorderColor: if disabled { p.Line } else { border },
                Cursor: if disabled { Cursor.Default } else { Cursor.Pointer },
                AccessibilityName: label,
                HoverStyle: Style{BackgroundColor: if kind == BtnKind.Primary || kind == BtnKind.Danger { bg } else { p.Hover }, Opacity: if kind == BtnKind.Primary { 0.92 } else { 1.0 }},
                ActiveStyle: Style{Transform: Transform.Scaling(0.97)},
                FocusStyle: Style{OutlineWidth: 2.0, OutlineOffset: 2.0, OutlineColor: p.Accent},
                TransitionMs: TransitionMs,
                content,
            }
        }

        /// Panel with a "LABEL // SUBLABEL" header strip and a chamfered corner.
        func Panel(p Palette, label string, sub string?, content Blob, trailing Blob? = nil, grow bool = false, key string? = nil) Blob {
            let header = Row{
                Height: 34.0,
                Padding: Edges(0.0, 12.0),
                Gap: 8.0,
                AlignItems: AlignItems.Center,
                BackgroundColor: p.Surface2,
                BorderWidth: Edges{Bottom: 1.0},
                BorderColor: Edges[Color]{Bottom: p.Line},
                FlexShrink: 0.0,
                Caps(label, p.Accent, 13.0, 600.0),
            }
            if let s = sub {
                header.Add(Caps("//", p.LineStrong, 13.0, 600.0))
                header.Add(Caps(s, p.Muted, 13.0, 500.0))
            }
            header.Add(Container{Flex: 1.0})
            if let t = trailing {
                header.Add(t)
            }
            let border = if p.HighContrast { 2.0 } else { 1.0 }
            let panel = Column{
                BackgroundColor: p.Surface,
                BorderWidth: border,
                BorderColor: p.LineStrong,
                MinWidth: 0.0,
                MinHeight: 0.0,
                Overflow: Overflow.Hidden,
                header,
                content,
            }
            // The chamfer is laid over a borderless wrapper rather than inside the
            // bordered, clipping panel: inside, the clip kept the panel's own
            // border visible across the cut corner.
            let frame = Column{
                Key: key,
                MinWidth: 0.0,
                MinHeight: 0.0,
                panel,
                Chamfer(p, border),
            }
            if grow {
                frame.Flex = 1.0
                panel.Flex = 1.0
            } else {
                frame.FlexShrink = 0.0
                panel.FlexShrink = 0.0
            }
            return frame
        }

        /// The one Deck flourish: a 45° 10 px chamfer on the top-right corner.
        /// Covers the corner (border included) with the page ground, then draws
        /// the diagonal edge at the border's width so it joins the top and right edges.
        func Chamfer(p Palette, border float64 = 1.0) Blob -> Shape{
            Position: PositionType.Absolute,
            Top: 0.0,
            Right: 0.0,
            Width: 10.0,
            Height: 10.0,
            Draw: (painter Painter, size LayoutSize) -> {
                painter.Fill = Paint(p.Bg)
                painter.Triangle(Point(0.0, 0.0), Point(size.Width, 0.0), Point(size.Width, size.Height))
                painter.Fill = nil
                painter.Stroke = Stroke(Paint(p.LineStrong), border)
                let h = border / 2.0
                painter.Line(0.0, h, size.Width - h, size.Height)
            },
            Accessibility: Accessibility{Hidden: true},
        }

        /// Segmented level bar. `fraction` nil = indeterminate (static diagonal hatching).
        func LevelBar(p Palette, fraction float64?, segments int32 = 16, height float64 = 12.0, tone Color? = nil) Blob {
            let fill = tone ?? p.Accent
            return Shape{
                Height: height,
                Flex: 1.0,
                MinWidth: 60.0,
                Draw: (painter Painter, size LayoutSize) -> {
                    let gap = 2.0
                    let w = (size.Width - gap * float64(segments - 1)) / float64(segments)
                    if let f = fraction {
                        let lit = int32(Math.Round(Math.Clamp(f, 0.0, 1.0) * float64(segments)))
                        for i in 0 ... segments {
                            painter.Fill = Paint(if i < lit { fill } else { p.Surface2 })
                            painter.Rect(float64(i) * (w + gap), 0.0, w, size.Height)
                        }
                    } else {
                        for i in 0 ... segments {
                            painter.Fill = Paint(if i % 2 == 0 { fill.WithAlpha(0.55) } else { p.Surface2 })
                            painter.Rect(float64(i) * (w + gap), 0.0, w, size.Height)
                        }
                    }
                },
                AccessibilityName: if let f = fraction { "${int32(f * 100.0)} percent" } else { "In progress" },
            }
        }

        /// −62° hazard stripes; only ever a thin top edge of a CAUTION band.
        func Hazard(p Palette, height float64 = 6.0) Blob -> Shape{
            Height: height,
            Width: Length.Percent(100.0),
            Draw: (painter Painter, size LayoutSize) -> {
                painter.Fill = Paint(if p.Dark { Color.Hex(0x47190D) } else { Color.Hex(0x3A2A10) })
                painter.Rect(0.0, 0.0, size.Width, size.Height)
                painter.Fill = Paint(p.Warn)
                let slant = size.Height / Math.Tan(62.0 * Math.PI / 180.0)
                var x = -slant
                while x < size.Width {
                    let pts = []Point{Point(x + slant, 0.0), Point(x + slant + 13.0, 0.0), Point(x + 13.0, size.Height), Point(x, size.Height)}
                    painter.Polyline(pts, true)
                    x += 25.0
                }
            },
            Accessibility: Accessibility{Hidden: true},
        }

        /// Decorative hex field: allowed only as empty-state art.
        func HexField(p Palette, width float64, height float64) Blob -> Shape{
            Width: width,
            Height: height,
            Draw: (painter Painter, size LayoutSize) -> {
                let r = 18.0
                let h = r * Math.Sqrt(3.0)
                painter.Fill = nil
                var row = 0
                var y = r
                while y < size.Height + r {
                    var x = if row % 2 == 0 { r } else { r * 2.5 }
                    while x < size.Width + r {
                        let dx = x - size.Width / 2.0
                        let dy = y - size.Height / 2.0
                        let d = Math.Sqrt(dx * dx + dy * dy) / (size.Width / 2.0)
                        let alpha = Math.Clamp(0.55 - d * 0.5, 0.04, 0.55)
                        painter.Stroke = Stroke(Paint(p.Accent.WithAlpha(alpha)), 1.0)
                        painter.Polygon(Point(x, y), r - 2.0, 6, 0.0)
                        x += r * 3.0
                    }
                    y += h / 2.0
                    row += 1
                }
            },
            Accessibility: Accessibility{Hidden: true},
        }

        /// A small segmented choice (theme toggle, sub-views).
        func Segmented(p Palette, items []string, labels []string, selected string, onSelect Callback[string]) Blob {
            let row = Row{
                Height: 28.0,
                BorderWidth: 1.0,
                BorderColor: p.LineStrong,
                FlexShrink: 0.0,
            }
            for i in 0 ... items.Length {
                let id = items[i]
                let on = id == selected
                row.Add(Button{
                    Key: id,
                    OnClick: () -> onSelect.Invoke(id),
                    Padding: Edges(0.0, 10.0),
                    Height: Length.Percent(100.0),
                    AlignItems: AlignItems.Center,
                    JustifyContent: JustifyContent.Center,
                    BackgroundColor: if on { p.Accent } else { Color.Transparent },
                    HoverStyle: Style{BackgroundColor: if on { p.Accent } else { p.Hover }},
                    FocusStyle: Style{OutlineWidth: 2.0, OutlineOffset: 2.0, OutlineColor: p.Accent},
                    Cursor: Cursor.Pointer,
                    AccessibilityName: labels[i],
                    Caps(labels[i], if on { p.OnAccent } else { p.Muted }, 13.0, 600.0),
                })
            }
            return row
        }

        func Divider(p Palette) Blob -> Container{Height: 1.0, Width: Length.Percent(100.0), BackgroundColor: p.Line, FlexShrink: 0.0}

        func VDivider(p Palette, height float64 = 24.0) Blob -> Container{Width: 1.0, Height: height, BackgroundColor: p.Line, FlexShrink: 0.0}

        func Spacer() Blob -> Container{Flex: 1.0}
    }
}
