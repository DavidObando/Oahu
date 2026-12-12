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

/// One node in a 3-stage MAGI-style consensus / pipeline triad diagram.
data class TriadStage(
    Code string,
    Label string,
    Status string,
    State PlateState
)

/// The Deck component kit: small pure functions returning Goo blobs.
class Ui {
    shared {
        /// Style transitions (ms); 0 under reduced motion and in snapshot mode.
        var TransitionMs float64 = 120.0

        /// Whether to show Japanese telemetry micro-tags in chrome headers.
        var BilingualTags bool = true

        /// Phosphor bloom is active only on dark colour themes (never Daylight, Mono, or HC).
        func GlowEnabled(p Palette) bool -> p.Dark && !p.HighContrast && p.Id != "mono" && p.Id != "mono-hc"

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

        /// Rectangular status badge: icon + WORD (+ optional value) with subtle phosphor bloom on dark themes.
        func Plate(p Palette, state PlateState, word string, value string? = nil) Blob {
            let fg = PlateColor(p, state)
            let filled = state == PlateState.Critical
            let borderCol = if filled { p.AlertFill } else { fg }
            let row = Row{
                Gap: 6.0,
                AlignItems: AlignItems.Center,
                FlexShrink: 0.0,
                Padding: Edges(2.0, 8.0),
                Height: 24.0,
                BorderWidth: if p.HighContrast { 2.0 } else { 1.0 },
                BorderColor: borderCol,
                BackgroundColor: if filled { p.AlertFill } else { p.Surface },
                AccessibilityName: if let v = value { word + " " + v } else { word },
                Icon(PlateIcon(state), 13.0, fg),
                Caps(word, fg, 13.0, 600.0),
            }
            if let v = value {
                row.Add(Text{Content: v, FontFamily: Fonts.Mono, FontSize: 12.0, Color: if filled { p.OnAlert } else { p.Ink }, TextWrap: TextWrap.NoWrap})
            }
            if GlowEnabled(p) && state != PlateState.Standby {
                row.Add(Shape{
                    Position: PositionType.Absolute,
                    Top: 0.0,
                    Left: 0.0,
                    Right: 0.0,
                    Bottom: 0.0,
                    Draw: (painter Painter, size LayoutSize) -> {
                        painter.Fill = nil
                        painter.Stroke = Stroke(Paint(borderCol.WithAlpha(0.18)), 3.0)
                        painter.Rect(0.5, 0.5, size.Width - 1.0, size.Height - 1.0)
                    },
                    Accessibility: Accessibility{Hidden: true},
                })
            }
            return row
        }

        /// Large Synchro-Ratio style hero telemetry readout for active operations.
        func HeroReadout(p Palette, label string, value string, sub string? = nil, tone Color? = nil, jp string? = nil) Blob {
            let accent = tone ?? p.Accent
            let head = Row{
                Gap: 6.0,
                AlignItems: AlignItems.Center,
                Caps(label, p.Muted, 12.0, 600.0),
            }
            if BilingualTags {
                if let j = jp {
                    head.Add(Text{Content: j, FontSize: 11.0, Color: p.LineStrong, TextWrap: TextWrap.NoWrap})
                }
            }
            let col = Column{
                Gap: 1.0,
                FlexShrink: 0.0,
                head,
                Text{
                    Content: value,
                    FontFamily: Fonts.Display,
                    FontSize: 34.0,
                    FontWeight: 600.0,
                    LetterSpacing: 1.4,
                    LineHeight: 1.05,
                    Color: accent,
                    TextWrap: TextWrap.NoWrap,
                },
            }
            if let s = sub {
                col.Add(Mono(s, p.Muted, 11.5))
            }
            return col
        }

        /// Suite-unified top-left unit badge: UNIT-01 // OAHU.
        func UnitBadge(p Palette, unitCode string, name string, role string, width float64 = 92.0) Blob {
            return Column{
                Width: width,
                Height: Length.Percent(100.0),
                AlignItems: AlignItems.Center,
                JustifyContent: JustifyContent.Center,
                FlexShrink: 0.0,
                Gap: 1.0,
                BackgroundColor: p.Bg,
                BorderStartWidth: 3.0,
                BorderStartColor: p.Accent,
                BorderWidth: Edges{Right: 1.0},
                BorderColor: Edges[Color]{Right: p.Line},
                AccessibilityName: name,
                Scanlines(p),
                Text{
                    Content: "UNIT-${unitCode} · ${role}",
                    FontFamily: Fonts.Mono,
                    FontSize: 9.5,
                    Color: p.Muted,
                    TextWrap: TextWrap.NoWrap,
                },
                Display(name, p.Accent, 23.0),
            }
        }

        /// Ultra-subtle CRT scanline texture; allowed only on chrome headers, empty states, and telemetry strips.
        func Scanlines(p Palette) Blob {
            if !p.Dark || p.HighContrast {
                return Container{Display: Display.None}
            }
            return Shape{
                Position: PositionType.Absolute,
                Top: 0.0,
                Left: 0.0,
                Right: 0.0,
                Bottom: 0.0,
                Draw: (painter Painter, size LayoutSize) -> {
                    painter.Fill = Paint(Color.Rgba(0, 0, 0, 22))
                    var y = 0.0
                    while y < size.Height {
                        painter.Rect(0.0, y, size.Width, 1.0)
                        y += 3.0
                    }
                },
                Accessibility: Accessibility{Hidden: true},
            }
        }

        /// Clipped hexagonal warning emblem for alert/error banners.
        func EmergencyHex(p Palette, critical bool = false, size float64 = 28.0) Blob {
            let stroke = if critical { p.AlertFill } else { p.AlertText }
            return Shape{
                Width: size,
                Height: size,
                FlexShrink: 0.0,
                Draw: (painter Painter, size LayoutSize) -> {
                    let cx = size.Width / 2.0
                    let cy = size.Height / 2.0
                    let r = Math.Min(cx, cy) - 1.5
                    if GlowEnabled(p) {
                        painter.Fill = nil
                        painter.Stroke = Stroke(Paint(stroke.WithAlpha(0.24)), 3.5)
                        painter.Polygon(Point(cx, cy), r, 6, 0.0)
                    }
                    painter.Fill = Paint(if critical { p.AlertFill } else { p.Surface })
                    painter.Stroke = Stroke(Paint(stroke), 1.5)
                    painter.Polygon(Point(cx, cy), r, 6, 0.0)
                    // Inner exclamation mark
                    let fg = if critical { p.OnAlert } else { stroke }
                    painter.Fill = Paint(fg)
                    painter.Stroke = nil
                    painter.Rect(cx - 1.2, cy - r * 0.48, 2.4, r * 0.56)
                    painter.Rect(cx - 1.2, cy + r * 0.22, 2.4, 2.4)
                },
                Accessibility: Accessibility{Hidden: true},
            }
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

        /// Panel with an architectural "01 · LABEL // SUBLABEL" header strip,
        /// accent left rail, corner registration ticks, and chamfered corner(s).
        func Panel(
            p Palette,
            label string,
            sub string?,
            content Blob,
            trailing Blob? = nil,
            grow bool = false,
            key string? = nil,
            index string? = nil,
            jp string? = nil,
            doubleChamfer bool = false
        ) Blob {
            let header = Row{
                Height: 34.0,
                Padding: Edges(0.0, 12.0, 0.0, 10.0),
                Gap: 8.0,
                AlignItems: AlignItems.Center,
                BackgroundColor: p.Surface2,
                BorderStartWidth: 3.0,
                BorderStartColor: p.Accent,
                BorderWidth: Edges{Bottom: 1.0},
                BorderColor: Edges[Color]{Bottom: p.Line},
                FlexShrink: 0.0,
            }
            if let idx = index {
                header.Add(Text{
                    Content: idx,
                    FontFamily: Fonts.Mono,
                    FontSize: 11.0,
                    Color: p.OnAccent,
                    BackgroundColor: p.Accent,
                    Padding: Edges(1.0, 5.0),
                    TextWrap: TextWrap.NoWrap,
                })
            }
            header.Add(Caps(label, p.Accent, 13.0, 600.0))
            if let s = sub {
                header.Add(Caps("//", p.LineStrong, 13.0, 600.0))
                header.Add(Caps(s, p.Muted, 13.0, 500.0))
            }
            if BilingualTags {
                if let j = jp {
                    header.Add(Text{Content: j, FontSize: 11.5, Color: p.LineStrong, TextWrap: TextWrap.NoWrap})
                }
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
                CornerTicks(p, doubleChamfer),
            }
            if doubleChamfer {
                frame.Add(ChamferBottomLeft(p, border))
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

        /// The Deck flourish: a 45° 10 px chamfer on the top-right corner.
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

        /// Matching bottom-left 45° 10 px chamfer for hero panels and modal overlays.
        func ChamferBottomLeft(p Palette, border float64 = 1.0) Blob -> Shape{
            Position: PositionType.Absolute,
            Bottom: 0.0,
            Left: 0.0,
            Width: 10.0,
            Height: 10.0,
            Draw: (painter Painter, size LayoutSize) -> {
                painter.Fill = Paint(p.Bg)
                painter.Triangle(Point(0.0, 0.0), Point(0.0, size.Height), Point(size.Width, size.Height))
                painter.Fill = nil
                painter.Stroke = Stroke(Paint(p.LineStrong), border)
                let h = border / 2.0
                painter.Line(h, 0.0, size.Width, size.Height - h)
            },
            Accessibility: Accessibility{Hidden: true},
        }

        /// Subtle registration ticks on uncut panel corners.
        func CornerTicks(p Palette, skipBottomLeft bool = false) Blob -> Shape{
            Position: PositionType.Absolute,
            Top: 0.0,
            Left: 0.0,
            Right: 0.0,
            Bottom: 0.0,
            Draw: (painter Painter, size LayoutSize) -> {
                let tick = 7.0
                painter.Fill = nil
                painter.Stroke = Stroke(Paint(p.Accent), 1.5)
                // Top-left L tick
                painter.Line(0.75, 0.75, tick, 0.75)
                painter.Line(0.75, 0.75, 0.75, tick)
                // Bottom-right L tick
                painter.Line(size.Width - tick, size.Height - 0.75, size.Width - 0.75, size.Height - 0.75)
                painter.Line(size.Width - 0.75, size.Height - tick, size.Width - 0.75, size.Height - 0.75)
                if !skipBottomLeft {
                    painter.Line(0.75, size.Height - tick, 0.75, size.Height - 0.75)
                    painter.Line(0.75, size.Height - 0.75, tick, size.Height - 0.75)
                }
            },
            Accessibility: Accessibility{Hidden: true},
        }

        /// Segmented level bar with phosphor bloom and a bright leading-edge peak segment.
        func LevelBar(p Palette, fraction float64?, segments int32 = 16, height float64 = 12.0, tone Color? = nil) Blob {
            let fill = tone ?? p.Accent
            let glow = GlowEnabled(p)
            let peak = Color.Lerp(fill, Color.Hex(0xFFFFFF), 0.35)
            return Shape{
                Height: height,
                Flex: 1.0,
                MinWidth: 60.0,
                Draw: (painter Painter, size LayoutSize) -> {
                    let gap = 2.0
                    let w = (size.Width - gap * float64(segments - 1)) / float64(segments)
                    if let f = fraction {
                        let lit = int32(Math.Round(Math.Clamp(f, 0.0, 1.0) * float64(segments)))
                        if glow && lit > 0 {
                            let litWidth = float64(lit) * w + float64(lit - 1) * gap
                            painter.Fill = Paint(fill.WithAlpha(0.18))
                            painter.Rect(0.0, -1.5, litWidth, size.Height + 3.0)
                        }
                        for i in 0 ... segments {
                            let isPeak = i == lit - 1 && lit < segments
                            painter.Fill = Paint(if i < lit { if isPeak { peak } else { fill } } else { p.Surface2 })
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

        /// MAGI-style 3-stage pipeline / consensus triad diagram.
        func PipelineTriad(p Palette, stages []TriadStage) Blob {
            let row = Row{
                AlignItems: AlignItems.Center,
                Gap: 0.0,
                Width: Length.Percent(100.0),
            }
            for i in 0 ... stages.Length {
                let s = stages[i]
                let active = s.State != PlateState.Standby
                let col = PlateColor(p, s.State)
                let box = Column{
                    Flex: 1.0,
                    MinWidth: 0.0,
                    Padding: Edges(6.0, 10.0),
                    Gap: 2.0,
                    BackgroundColor: if s.State == PlateState.Busy { p.Selection } else { p.Bg },
                    BorderWidth: if p.HighContrast { 2.0 } else { 1.0 },
                    BorderColor: if active { col } else { p.Line },
                    BorderStartWidth: 3.0,
                    BorderStartColor: if active { col } else { p.Line },
                    Row{
                        Gap: 6.0,
                        AlignItems: AlignItems.Center,
                        Text{Content: s.Code, FontFamily: Fonts.Mono, FontSize: 10.5, Color: if active { col } else { p.Muted }, TextWrap: TextWrap.NoWrap},
                        Caps(s.Label, if active { p.Ink } else { p.Muted }, 13.0, 600.0),
                    },
                    Text{Content: s.Status, FontFamily: Fonts.Mono, FontSize: 11.0, Color: if active { col } else { p.Muted }, TextWrap: TextWrap.NoWrap, TextTrimming: TextTrimming.Ellipsis},
                }
                row.Add(box)
                if i + 1 < stages.Length {
                    let nextActive = stages[i + 1].State != PlateState.Standby
                    let linkOn = active && nextActive
                    let linkCol = if linkOn { p.Accent } else { p.Muted }
                    row.Add(Shape{
                        Width: 28.0,
                        Height: 16.0,
                        FlexShrink: 0.0,
                        Draw: (painter Painter, size LayoutSize) -> {
                            let mid = size.Height / 2.0
                            if linkOn {
                                painter.Stroke = Stroke(Paint(linkCol), 1.5)
                                painter.Line(2.0, mid - 2.0, size.Width - 2.0, mid - 2.0)
                                painter.Line(2.0, mid + 2.0, size.Width - 2.0, mid + 2.0)
                            } else {
                                painter.Stroke = Stroke.Dashed(Paint(linkCol), 1.0, []float64{3.0, 3.0})
                                painter.Line(2.0, mid, size.Width - 2.0, mid)
                            }
                        },
                        Accessibility: Accessibility{Hidden: true},
                    })
                }
            }
            return row
        }

        /// Dual-channel Evangelion phase harmonic oscilloscope + vertical level ticks.
        func Waveform(p Palette, progress float64, active bool, phase int32 = 0, height float64 = 54.0) Blob {
            let glow = GlowEnabled(p)
            return Shape{
                Height: height,
                Flex: 1.0,
                MinWidth: 120.0,
                Draw: (painter Painter, size LayoutSize) -> {
                    painter.Fill = Paint(p.Bg)
                    painter.Stroke = Stroke(Paint(p.Line), 1.0)
                    painter.Rect(0.5, 0.5, size.Width - 1.0, size.Height - 1.0)
                    let mid = size.Height / 2.0
                    // Subtle telemetry reticle grid
                    painter.Fill = nil
                    painter.Stroke = Stroke(Paint(p.Line), 1.0)
                    painter.Line(0.0, mid, size.Width, mid)
                    var gx = 32.0
                    while gx < size.Width {
                        painter.Line(gx, 0.0, gx, size.Height)
                        gx += 32.0
                    }
                    // Progress curtain
                    let splitX = Math.Clamp(progress, 0.0, 1.0) * size.Width
                    if splitX > 1.0 {
                        painter.Fill = Paint(p.Accent.WithAlpha(if p.Dark { 0.08 } else { 0.10 }))
                        painter.Rect(0.0, 0.0, splitX, size.Height)
                    }
                    // Dual-channel phase sine harmonics
                    let samples = 48
                    let primary = [samples]Point
                    let secondary = [samples]Point
                    let amp = if active { size.Height * 0.34 } else { size.Height * 0.11 }
                    let ph = float64(phase) * 0.35
                    for i in 0 ... samples {
                        let t = float64(i) / float64(samples - 1)
                        let x = t * size.Width
                        let env = 0.45 + 0.55 * Math.Sin(t * Math.PI)
                        let y1 = mid + Math.Sin(t * 12.0 + ph) * amp * env
                        let y2 = mid + Math.Sin(t * 12.0 + ph + 0.75) * amp * 0.58 * env
                        primary[i] = Point(x, y1)
                        secondary[i] = Point(x, y2)
                    }
                    painter.Fill = nil
                    let secCol = if active { p.Info.WithAlpha(0.65) } else { p.Muted.WithAlpha(0.35) }
                    painter.Stroke = Stroke(Paint(secCol), 1.2)
                    painter.Polyline(secondary, false)
                    let priCol = if active { p.Accent } else { p.LineStrong }
                    if glow && active {
                        painter.Stroke = Stroke(Paint(priCol.WithAlpha(0.28)), 4.0)
                        painter.Polyline(primary, false)
                    }
                    painter.Stroke = Stroke(Paint(priCol), 1.8)
                    painter.Polyline(primary, false)
                },
                Accessibility: Accessibility{Hidden: true},
            }
        }

        /// Compact colour swatch row showing all 5 Deck theme palettes in Settings.
        func ThemeSwatches(p Palette, currentId string, onSelect Callback[string]) Blob {
            let ids = []string{"deck", "unit01", "unit02", "mono", "daylight"}
            let labels = []string{"Deck", "Unit-01", "Unit-02", "Mono", "Daylight"}
            let row = Row{Gap: 8.0, FlexWrap: FlexWrap.Wrap}
            for i in 0 ... ids.Length {
                let id = ids[i]
                let sample = Palettes.For(Palettes.ParseTheme(id) ?? ThemeChoice.Deck, false)
                let active = currentId == id
                row.Add(Button{
                    Key: "swatch-" + id,
                    OnClick: () -> onSelect.Invoke(id),
                    Padding: Edges(6.0, 10.0),
                    Gap: 6.0,
                    FlexDirection: FlexDirection.Row,
                    AlignItems: AlignItems.Center,
                    BackgroundColor: sample.Bg,
                    BorderWidth: if active { 2.0 } else { 1.0 },
                    BorderColor: if active { p.Accent } else { sample.LineStrong },
                    Cursor: Cursor.Pointer,
                    AccessibilityName: labels[i] + " theme",
                    Container{Width: 10.0, Height: 10.0, BackgroundColor: sample.Accent},
                    Container{Width: 10.0, Height: 10.0, BackgroundColor: sample.Ok},
                    Caps(labels[i], sample.Ink, 12.0, 600.0),
                })
            }
            return row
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
