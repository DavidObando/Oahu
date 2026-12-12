package Oahu.App

import Goo
import Goo.Widgets
import Oahu.BooksDatabase
import Oahu.Presentation
import System
import System.Collections.Generic
import System.IO
import System.Linq
import System.Threading.Tasks

partial class Shell {
    // Cover images, decoded off the UI thread and kept per ASIN.
    private let covers Dictionary[string, ImageSource?] = Dictionary[string, ImageSource?]()
    private var columnWidths IReadOnlyDictionary[string, float64]? = nil

    private func RequestCover(book BookItem?) {
        guard let b = book else {
            return
        }
        let asin = b.Asin
        if covers.ContainsKey(asin) {
            return
        }
        guard let path = b.CoverImagePath else {
            return
        }
        covers[asin] = nil
        let _ = Task.Run(() -> {
            var image ImageSource? = nil
            try {
                image = ImageSource.LoadThumbnail(path, 480, 480)
            } catch (Exception) {
                image = nil
            }
            vm.Ui.Run(() -> {
                covers[asin] = image
                QueueRebuild()
            })
        })
    }

    private func HeaderStyle() Style -> Style{
        BackgroundColor: p.Surface2,
        FontFamily: Fonts.Display,
        FontSize: 13.0,
        FontWeight: 600.0,
        LetterSpacing: 1.0,
        TextTransform: TextTransform.Uppercase,
        Color: p.Muted,
    }

    private func PageTitle(title string, sub string?) Blob {
        let row = Row{
            Gap: 12.0,
            AlignItems: AlignItems.End,
            FlexShrink: 0.0,
            Ui.Display(title, p.Ink, 26.0),
        }
        if let s = sub {
            row.Add(Container{Padding: Edges{Bottom: 4.0}, Ui.Mono(s, p.Muted, 12.5)})
        }
        return row
    }

    private func StatePlate(label StateLabel) Blob -> Ui.Plate(p, Plate(label.Tone), label.Word)

    // ---- library ------------------------------------------------------------------

    private func LibraryPage() Blob {
        let filter = library.FilterText
        let shown = library.VisibleBooks.Count
        let total = library.Books.Count
        let toolbar = Row{
            Gap: 8.0,
            AlignItems: AlignItems.Center,
            FlexShrink: 0.0,
            Container{
                Width: 320.0,
                FlexShrink: 1.0,
                MinWidth: 160.0,
                TextField{
                    Key: "filter",
                    Handle: filterHandle,
                    Value: filter,
                    Placeholder: "Filter by title, author, narrator or series",
                    Clearable: true,
                    Leading: Ui.Icon(Icons.Search, 16.0, p.Muted),
                    AccessibilityName: "Filter books",
                    OnChange: (v string) -> {
                        library.FilterText = v
                    },
                    OnSubmit: (v string) -> {
                        library.FilterText = v
                    },
                },
            },
            Ui.Btn(p, "Select all", () -> library.SelectAll(), BtnKind.Ghost, shown == 0),
            Ui.Btn(p, "Deselect all", () -> library.DeselectAll(), BtnKind.Ghost, library.SelectedCount == 0),
            Ui.Spacer(),
            Ui.Btn(p, "Downloads folder", () -> library.OpenDownloadsFolder(), BtnKind.Ghost, !library.CanOpenDownloadsFolder, Icons.Folder),
        }
        let footer = Row{
            Padding: Edges(10.0, 12.0),
            Gap: 10.0,
            AlignItems: AlignItems.Center,
            FlexShrink: 0.0,
            BackgroundColor: p.Surface2,
            BorderWidth: Edges{Top: 1.0},
            BorderColor: Edges[Color]{Top: p.Line},
            Ui.Mono("${library.SelectedCount} selected", if library.SelectedCount > 0 { p.Ink } else { p.Muted }, 12.5),
            Ui.Spacer(),
            Ui.Btn(p, "Queue for download", () -> {
                library.QueueSelected()
            }, BtnKind.Primary, !library.CanQueueSelected, Icons.Download),
        }
        let gridPanel = Ui.Panel(p, "Books", if filter.Trim().Length > 0 { "${shown} of ${total}" } else { "${total}" }, Column{
            Flex: 1.0,
            MinHeight: 0.0,
            Container{Flex: 1.0, MinHeight: 0.0, BooksGrid()},
            footer,
        }, nil, true, "books", "01", "蔵書")
        return Column{
            Flex: 1.0,
            MinHeight: 0.0,
            Padding: 20.0,
            Gap: 14.0,
            PageTitle("Library", if vm.IsSignedIn { "${total} titles" } else { nil }),
            toolbar,
            Row{
                Flex: 1.0,
                MinHeight: 0.0,
                Gap: 16.0,
                Column{Flex: 1.0, MinWidth: 0.0, MinHeight: 0.0, gridPanel},
                Column{Width: 300.0, FlexShrink: 0.0, MinHeight: 0.0, DetailPanel()},
            },
        }
    }

    private func SortsFromLibrary() IReadOnlyList[DataGridSortColumn] {
        let dir = if library.SortDescending { SortDirection.Descending } else { SortDirection.Ascending }
        return []DataGridSortColumn{DataGridSortColumn(library.SortColumn, dir)}
    }

    private func BooksGrid() Blob {
        let empty = if !vm.IsSignedIn {
            "Sign in to see your Audible library."
        } else if library.FilterText.Trim().Length > 0 {
            "No books match “${library.FilterText.Trim()}”."
        } else {
            "Your library is empty. Refresh to fetch it from Audible."
        }
        return DataGrid[BookItem]{
            Key: "library",
            Columns: []DataGridColumn[BookItem]{
                DataGridColumn[BookItem]{
                    Id: "title", Header: "Title", Value: (b BookItem) -> b.Title, Flex: 1.0, MinWidth: 160.0, Sortable: true, Resizable: true,
                    Cell: (b BookItem) -> TitleCell(b),
                },
                DataGridColumn[BookItem]{
                    Id: "author", Header: "Author", Value: (b BookItem) -> b.Author, Width: 140.0, Sortable: true, Resizable: true,
                    Cell: (b BookItem) -> Text{Content: b.Author, FontSize: 13.5, Color: p.Ink, TextWrap: TextWrap.NoWrap, TextTrimming: TextTrimming.Ellipsis, MinWidth: 0.0},
                },
                DataGridColumn[BookItem]{
                    Id: "narrator", Header: "Narrator", Value: (b BookItem) -> b.Narrator, Width: 130.0, Sortable: true, Resizable: true,
                    Cell: (b BookItem) -> Text{Content: b.Narrator, FontSize: 13.5, Color: p.Muted, TextWrap: TextWrap.NoWrap, TextTrimming: TextTrimming.Ellipsis, MinWidth: 0.0},
                },
                DataGridColumn[BookItem]{
                    Id: "duration", Header: "Length", Value: (b BookItem) -> b.DurationText, Width: 80.0, Sortable: true, Alignment: TextAlign.Right,
                    Cell: (b BookItem) -> Text{Content: b.DurationText, FontFamily: Fonts.Mono, FontSize: 12.5, Color: p.Ink, Width: Length.Percent(100.0), TextAlign: TextAlign.Right, TextWrap: TextWrap.NoWrap},
                },
                DataGridColumn[BookItem]{
                    Id: "purchased", Header: "Purchased", Value: (b BookItem) -> b.PurchasedText, Width: 96.0, Sortable: true,
                    Cell: (b BookItem) -> Text{Content: b.PurchasedText, FontFamily: Fonts.Mono, FontSize: 12.5, Color: p.Muted, TextWrap: TextWrap.NoWrap},
                },
                DataGridColumn[BookItem]{
                    Id: "state", Header: "State", Value: (b BookItem) -> b.StateLabel.Word, Width: 164.0, Sortable: true,
                    Cell: (b BookItem) -> StatePlate(b.StateLabel),
                },
            },
            Rows: library.VisibleBooks,
            RowVersion: library.Version,
            RowKey: (b BookItem) -> b.Asin,
            RowLabel: (b BookItem) -> b.Title + ", " + b.StateLabel.Word,
            Sorts: SortsFromLibrary(),
            OnSortChange: (next IReadOnlyList[DataGridSortColumn]) -> {
                if next.Count > 0 {
                    library.SetSort(next[0].ColumnId, next[0].Direction == SortDirection.Descending)
                } else {
                    library.SetSort("title", false)
                }
            },
            ColumnWidths: columnWidths,
            OnColumnWidthsChange: (w IReadOnlyDictionary[string, float64]) -> {
                columnWidths = w
            },
            SelectionMode: SelectionMode.Multiple,
            ShowSelectionColumn: true,
            SelectedIds: library.SelectedAsins.ToList(),
            AllSelected: library.AllVisibleSelected,
            OnSelectionChange: (ids IReadOnlyList[string]) -> library.SetSelection(ids),
            OnSelectAll: () -> library.ToggleSelectAllVisible(),
            OnRowClick: (id string) -> library.ShowBook(id),
            ShowRowHover: true,
            RowHeight: 36.0,
            HeaderHeight: 34.0,
            AccessibilityName: "Books in your library",
            HeaderStyle: HeaderStyle(),
            Style: Style{Width: Length.Percent(100.0), Height: Length.Percent(100.0), BorderWidth: 0.0},
            EmptyContent: Container{Padding: 24.0, Ui.Body(empty, p.Muted, 14.0)},
        }
    }

    /// The book shown in the detail panel is marked in the grid (accent bar + weight).
    private func TitleCell(b BookItem) Blob {
        let current = b.Asin == library.SelectedBookAsin
        return Row{
            Gap: 8.0,
            AlignItems: AlignItems.Center,
            MinWidth: 0.0,
            Width: Length.Percent(100.0),
            Container{Width: 3.0, Height: 18.0, FlexShrink: 0.0, BackgroundColor: if current { p.Accent } else { Color.Transparent }},
            Text{Content: b.Title, FontSize: 14.0, FontWeight: if current { 600.0 } else { 400.0 }, Color: p.Ink, TextWrap: TextWrap.NoWrap, TextTrimming: TextTrimming.Ellipsis, MinWidth: 0.0, FlexShrink: 1.0},
        }
    }

    private func CoverBlock(book BookItem) Blob {
        let frame = Container{
            Width: 104.0,
            Height: 104.0,
            FlexShrink: 0.0,
            BackgroundColor: p.Surface2,
            BorderWidth: 1.0,
            BorderColor: p.Line,
            AlignItems: AlignItems.Center,
            JustifyContent: JustifyContent.Center,
            Overflow: Overflow.Hidden,
        }
        if covers.TryGetValue(book.Asin, out var cached) {
            if let image = cached {
                frame.Add(Image{Source: image, Width: 104.0, Height: 104.0, Fit: ContentFit.Cover, AccessibilityName: "Cover of " + book.Title})
                return frame
            }
        }
        frame.Add(Ui.Icon(Icons.Headphones, 40.0, p.LineStrong))
        return frame
    }

    private func DetailPanel() Blob {
        guard let book = library.CurrentBook else {
            return Ui.Panel(p, "Details", nil, Column{
                Padding: 16.0,
                Ui.Body(if vm.IsSignedIn { "Select a book to see its details." } else { "No book selected." }, p.Muted, 13.5),
            }, nil, true, "detail", "02", "詳細")
        }
        RequestCover(book)
        let facts = Column{
            Gap: 10.0,
            Row{Gap: 12.0, Column{Flex: 1.0, MinWidth: 0.0, Ui.Readout(p, "Length", book.DurationText)}, Column{Flex: 1.0, MinWidth: 0.0, Ui.Readout(p, "Unabridged", book.UnabridgedText)}},
            Row{Gap: 12.0, Column{Flex: 1.0, MinWidth: 0.0, Ui.Readout(p, "Released", book.ReleaseText)}, Column{Flex: 1.0, MinWidth: 0.0, Ui.Readout(p, "Purchased", book.PurchasedText)}},
            Row{Gap: 12.0, Column{Flex: 1.0, MinWidth: 0.0, Ui.Readout(p, "Language", book.Language, false)}, Column{Flex: 1.0, MinWidth: 0.0, Ui.Readout(p, "Parts", book.PartsText)}},
            Ui.Readout(p, "Narrator", book.Narrator, false),
            Ui.Readout(p, "Publisher", book.Publisher, false),
        }
        if book.SeriesText.Length > 0 {
            facts.Add(Ui.Readout(p, "Series", book.SeriesText, false))
        }
        facts.Add(Ui.Readout(p, "ASIN", book.Asin))
        let body = Column{
            Padding: 16.0,
            Gap: 14.0,
            Row{
                Gap: 14.0,
                AlignItems: AlignItems.Start,
                CoverBlock(book),
                Column{
                    Gap: 6.0,
                    Flex: 1.0,
                    MinWidth: 0.0,
                    Text{Content: book.Title, FontSize: 16.0, FontWeight: 600.0, LineHeight: 1.3, Color: p.Ink, MinWidth: 0.0},
                    Ui.Body(book.Author, p.Muted, 13.5),
                    Container{Height: 4.0},
                    Row(){StatePlate(book.StateLabel)},
                },
            },
            Ui.Divider(p),
            facts,
        }
        if book.Description.Length > 0 {
            body.Add(Ui.Divider(p))
            body.Add(Text{Content: book.Description, FontSize: 13.5, LineHeight: 1.45, Color: p.Ink, MinWidth: 0.0})
        }
        return Ui.Panel(p, "Details", nil, Column{
            Flex: 1.0,
            MinHeight: 0.0,
            OverflowY: Overflow.Scroll,
            body,
        }, nil, true, "detail", "02", "詳細")
    }

    // ---- downloads ----------------------------------------------------------------

    private func DownloadPipelineStages() []TriadStage {
        var dlActive = false
        var decActive = false
        var outActive = false
        var anyError = false
        var doneCount = 0
        for item in downloads.Items {
            let st = item.State
            if st == EConversionState.Download || st == EConversionState.LicenseGranted || st == EConversionState.Downloading {
                dlActive = true
            } else if st == EConversionState.LocalLocked || st == EConversionState.Unlocking {
                decActive = true
            } else if st == EConversionState.Converting || st == EConversionState.LocalUnlocked || st == EConversionState.Exported || st == EConversionState.Converted {
                outActive = true
                if BookItem.IsDone(st) {
                    doneCount += 1
                }
            } else if st == EConversionState.DownloadError || st == EConversionState.LicenseDenied || st == EConversionState.UnlockingFailed || st == EConversionState.ConversionError {
                anyError = true
            }
        }
        let running = downloads.IsRunning
        let s1 = if anyError && !dlActive { PlateState.Alert } else if dlActive { PlateState.Busy } else if running || doneCount > 0 { PlateState.Nominal } else { PlateState.Standby }
        let s2 = if decActive { PlateState.Busy } else if doneCount > 0 { PlateState.Nominal } else { PlateState.Standby }
        let s3 = if outActive && running { PlateState.Busy } else if doneCount > 0 { PlateState.Nominal } else { PlateState.Standby }
        return []TriadStage{
            TriadStage("01", "Audible", if dlActive { "Receiving" } else if running { "Linked" } else { "Standby" }, s1),
            TriadStage("02", "Decrypt", if decActive { "Unlocking" } else if doneCount > 0 { "Verified" } else { "Standby" }, s2),
            TriadStage("03", if settings.ExportToAax { "M4B · AAX" } else { "M4B" }, if doneCount > 0 { "${doneCount} ready" } else if outActive { "Writing" } else { "Standby" }, s3),
        }
    }

    private func DownloadsPage() Blob {
        let running = downloads.IsRunning
        let toolbar = Row{
            Gap: 8.0,
            AlignItems: AlignItems.Center,
            FlexShrink: 0.0,
            Ui.Btn(p, "Run", Ui.Async(() -> downloads.RunAsync()), BtnKind.Primary, !downloads.CanRun, Icons.Play),
            Ui.Btn(p, if downloads.CancelRequested { "Cancelling…" } else { "Cancel" }, () -> downloads.Cancel(), BtnKind.Secondary, !running || downloads.CancelRequested, Icons.Close),
            Ui.Btn(p, "Remove selected", () -> downloads.RemoveSelected(), BtnKind.Ghost, !downloads.CanRemoveSelected, Icons.Trash),
            Ui.Spacer(),
            Ui.Mono("${downloads.QueuedCount} item(s) queued", p.Muted, 12.5),
        }
        let grid = DataGrid[DownloadItem]{
            Key: "queue",
            Columns: []DataGridColumn[DownloadItem]{
                DataGridColumn[DownloadItem]{
                    Id: "title", Header: "Title", Value: (d DownloadItem) -> d.Title, Flex: 1.0, MinWidth: 220.0, Resizable: true,
                    Cell: (d DownloadItem) -> Text{Content: d.Title, FontSize: 14.0, Color: p.Ink, TextWrap: TextWrap.NoWrap, TextTrimming: TextTrimming.Ellipsis, MinWidth: 0.0},
                },
                DataGridColumn[DownloadItem]{
                    Id: "author", Header: "Author", Value: (d DownloadItem) -> d.Author, Width: 180.0, Resizable: true,
                    Cell: (d DownloadItem) -> Text{Content: d.Author, FontSize: 13.5, Color: p.Muted, TextWrap: TextWrap.NoWrap, TextTrimming: TextTrimming.Ellipsis, MinWidth: 0.0},
                },
                DataGridColumn[DownloadItem]{
                    Id: "status", Header: "Status", Value: (d DownloadItem) -> d.StatusText, Width: 160.0,
                    Cell: (d DownloadItem) -> Ui.Plate(p, Plate(d.Tone), d.StatusText),
                },
                DataGridColumn[DownloadItem]{
                    Id: "progress", Header: "Progress", Value: (d DownloadItem) -> "${int32(d.Progress * 100.0)}%", Width: 220.0,
                    Cell: (d DownloadItem) -> Row{
                        Gap: 8.0,
                        AlignItems: AlignItems.Center,
                        Width: Length.Percent(100.0),
                        Ui.LevelBar(p, d.Progress, 14, 10.0),
                        Text{Content: "${int32(d.Progress * 100.0),3}%", FontFamily: Fonts.Mono, FontSize: 12.0, Color: p.Ink, Width: 40.0, FlexShrink: 0.0, TextWrap: TextWrap.NoWrap},
                    },
                },
            },
            Rows: downloads.Items,
            RowVersion: downloads.Version,
            RowKey: (d DownloadItem) -> d.Asin,
            RowLabel: (d DownloadItem) -> d.Title + ", " + d.StatusText,
            SelectionMode: SelectionMode.Multiple,
            ShowSelectionColumn: true,
            SelectedIds: downloads.SelectedAsins.ToList(),
            OnSelectionChange: (ids IReadOnlyList[string]) -> downloads.SetSelection(ids),
            ShowRowHover: true,
            RowHeight: 36.0,
            HeaderHeight: 34.0,
            AccessibilityName: "Download queue",
            HeaderStyle: HeaderStyle(),
            Style: Style{Width: Length.Percent(100.0), Height: Length.Percent(100.0), BorderWidth: 0.0},
            EmptyContent: Column{
                AlignItems: AlignItems.Center,
                JustifyContent: JustifyContent.Center,
                Gap: 10.0,
                Padding: 24.0,
                Ui.HexField(p, 280.0, 96.0),
                Ui.Body("Nothing queued. Select books in the library and choose Queue for download.", p.Muted, 14.0),
            },
        }
        let pct = int32(Math.Round(downloads.OverallProgress * 100.0))
        let wave Blob = if running && !ReducedMotion && !SnapshotMode {
            WaveformProps{P: p, Progress: downloads.OverallProgress, Active: true, Height: 60.0, Key: "dl-wave"}
        } else {
            Ui.Waveform(p, downloads.OverallProgress, running, 12, 60.0)
        }
        let telemetry = Ui.Panel(p, "Telemetry", "Pipeline", Column{
            Padding: 14.0,
            Gap: 12.0,
            Ui.Scanlines(p),
            Ui.PipelineTriad(p, DownloadPipelineStages()),
            Row{
                Gap: 18.0,
                AlignItems: AlignItems.Center,
                Ui.HeroReadout(p, "Sync ratio", "${pct}%", downloads.OverallStatusText, if running { p.Accent } else { p.Muted }, "進捗率"),
                Ui.VDivider(p, 48.0),
                Column{
                    Flex: 1.0,
                    MinWidth: 0.0,
                    Gap: 4.0,
                    Row{
                        Gap: 8.0,
                        AlignItems: AlignItems.Center,
                        Ui.Caps("Audio phase", p.Muted, 11.5),
                        Ui.Spacer(),
                        Ui.Mono(if running { "LIVE · DECRYPT STREAM" } else { "STANDBY" }, if running { p.Accent } else { p.Muted }, 11.0),
                    },
                    wave,
                },
            },
        }, nil, false, "telemetry", "02", "監視", true)
        return Column{
            Flex: 1.0,
            MinHeight: 0.0,
            Padding: 20.0,
            Gap: 14.0,
            PageTitle("Downloads", nil),
            toolbar,
            Ui.Panel(p, "Queue", "Download · Decrypt · Export", Column{
                Flex: 1.0,
                MinHeight: 0.0,
                Container{Flex: 1.0, MinHeight: 0.0, grid},
            }, nil, true, "queue", "01", "転送"),
            telemetry,
        }
    }

    // ---- settings -----------------------------------------------------------------

    private func FolderField(label string, value string, placeholder string, onChange Callback[string], browse Func[Task], disabled bool = false) Blob {
        return Column{
            Gap: 6.0,
            Ui.Caps(label, p.Muted, 12.0),
            Row{
                Gap: 8.0,
                AlignItems: AlignItems.Center,
                Container{
                    Flex: 1.0,
                    MinWidth: 0.0,
                    TextField{
                        Value: value,
                        Placeholder: placeholder,
                        Disabled: disabled,
                        AccessibilityName: label,
                        OnChange: onChange,
                    },
                },
                Ui.Btn(p, "Browse…", Ui.Async(browse), BtnKind.Secondary, disabled, Icons.Folder),
            },
        }
    }

    private func SettingsPage() Blob {
        let prefs = window?.Preferences
        let themeId = if followSystem { "system" } else { ThemeName(choice) }
        let downloadPanel = Ui.Panel(p, "Downloads", nil, Column{
            Padding: 16.0,
            Gap: 14.0,
            Checkbox{
                Value: settings.AutoUpdateLibrary,
                Label: "Update the library at startup",
                Description: "Fetch new purchases and cover images when Oahu starts.",
                OnChange: (v bool) -> {
                    settings.AutoUpdateLibrary = v
                },
            },
            Checkbox{
                Value: settings.MultiPartDownload,
                Label: "Multi-part download",
                Description: "Download books in parts where Audible offers them.",
                OnChange: (v bool) -> {
                    settings.MultiPartDownload = v
                },
            },
            Checkbox{
                Value: settings.KeepEncryptedFiles,
                Label: "Keep encrypted files",
                Description: "Keep the original .aax/.aaxc next to the decrypted copy.",
                OnChange: (v bool) -> {
                    settings.KeepEncryptedFiles = v
                },
            },
            Ui.Divider(p),
            FolderField("Download folder", settings.DownloadDirectory, "Choose a folder", (v string) -> {
                settings.DownloadDirectory = v
            }, () -> settings.BrowseDownloadDirectoryAsync()),
        })
        let exportPanel = Ui.Panel(p, "Export", "AAX", Column{
            Padding: 16.0,
            Gap: 14.0,
            Checkbox{
                Value: settings.ExportToAax,
                Label: "Export to AAX",
                Description: "Also write an .aax copy for players that need one.",
                OnChange: (v bool) -> {
                    settings.ExportToAax = v
                },
            },
            FolderField("Export folder", settings.ExportDirectory, "Choose a folder", (v string) -> {
                settings.ExportDirectory = v
            }, () -> settings.BrowseExportDirectoryAsync(), !settings.ExportToAax),
        })
        let configPanel = Ui.Panel(p, "Configuration", nil, Column{
            Padding: 16.0,
            Gap: 14.0,
            Checkbox{
                Value: settings.EncryptConfiguration,
                Label: "Encrypt configuration",
                Description: "Encrypt stored account tokens on this device.",
                OnChange: (v bool) -> {
                    settings.EncryptConfiguration = v
                },
            },
        })
        let appearance = Ui.Panel(p, "Appearance", "Themes", Column{
            Padding: 16.0,
            Gap: 14.0,
            Ui.ThemeSwatches(p, ThemeName(choice), (id string) -> {
                SetTheme(Palettes.ParseTheme(id) ?? ThemeChoice.Deck, false)
            }),
            RadioGroup{
                Items: []RadioOption{
                    RadioOption("system", "Follow the system", "Switches between Deck and Daylight with the OS appearance."),
                    RadioOption("deck", "Deck — NERV Amber", "Near-black ground with phosphor amber accent."),
                    RadioOption("unit01", "Unit-01 — Violet & Mint", "Obsidian-violet ground with electric violet and acid-mint telemetry."),
                    RadioOption("unit02", "Unit-02 — Vermilion & Gold", "Warm obsidian ground with vermilion accent and amber readouts."),
                    RadioOption("mono", "Mono — Zero-Hue Tactical", "High-contrast monochrome console; state conveyed by shape and text."),
                    RadioOption("daylight", "Daylight — Warm Paper", "Light ground for bright rooms."),
                },
                SelectedId: themeId,
                OnSelect: (id string) -> {
                    if id == "system" {
                        SetTheme(choice, true)
                    } else {
                        SetTheme(Palettes.ParseTheme(id) ?? ThemeChoice.Deck, false)
                    }
                },
            },
            Ui.Divider(p),
            Checkbox{
                Value: vm.BilingualTagsPreference,
                Label: "Bilingual telemetry micro-tags",
                Description: "Show subtle Japanese control-room sub-tags on panel headers and readouts.",
                OnChange: (v bool) -> {
                    vm.BilingualTagsPreference = v
                    Ui.BilingualTags = v
                    Rebuild()
                },
            },
            Ui.Divider(p),
            Row{
                Gap: 12.0,
                Column{Flex: 1.0, MinWidth: 0.0, Ui.Readout(p, "Reduced motion (OS)", PrefWord(prefs?.ReducedMotion))},
                Column{Flex: 1.0, MinWidth: 0.0, Ui.Readout(p, "Increased contrast (OS)", PrefWord(prefs?.HighContrast))},
            },
            Ui.Body("Increased contrast switches to pure black or white with 2 px borders. Reduced motion stops animations. Both follow the OS.", p.Muted, 13.0),
        }, nil, false, nil, "04", "外観")
        let account = Ui.Panel(p, "Account", nil, Column{
            Padding: 16.0,
            Gap: 12.0,
            if vm.IsSignedIn {
                Column{
                    Gap: 10.0,
                    Ui.Readout(p, "Signed in as", vm.ProfileDisplayName, false),
                    Ui.Readout(p, "Alias · region", vm.ProfileSubtitle.Replace(" • ", " · ")),
                    Row{
                        Gap: 8.0,
                        Ui.Btn(p, "Sign in again", Ui.Async(() -> vm.SignInAsync()), BtnKind.Secondary, vm.IsBusy || downloads.IsRunning, Icons.SignIn),
                        Ui.Btn(p, "Sign out", Ui.Async(() -> vm.SignOutAsync()), BtnKind.Danger, vm.IsBusy, Icons.SignOut),
                    },
                }
            } else {
                Column{
                    Gap: 10.0,
                    Ui.Body("No Audible account is set up. The setup wizard signs you in and picks the folders.", p.Muted, 13.5),
                    Row(){Ui.Btn(p, "Sign in", Ui.Async(() -> vm.SignInAsync()), BtnKind.Primary, vm.IsBusy || downloads.IsRunning, Icons.SignIn)},
                }
            },
        })
        return Column{
            Flex: 1.0,
            MinHeight: 0.0,
            Padding: 20.0,
            Gap: 14.0,
            OverflowY: Overflow.Scroll,
            PageTitle("Settings", nil),
            Row{
                Gap: 16.0,
                AlignItems: AlignItems.Start,
                FlexShrink: 0.0,
                Column{Flex: 1.0, MinWidth: 0.0, Gap: 16.0, downloadPanel, exportPanel},
                Column{Flex: 1.0, MinWidth: 0.0, Gap: 16.0, appearance, account, configPanel},
            },
        }
    }

    private func PrefWord(value bool?) string -> if let v = value { if v { "On" } else { "Off" } } else { "Not reported" }

    // ---- about --------------------------------------------------------------------

    private func AboutPage() Blob {
        let repo = "https://github.com/DavidObando/Oahu"
        let about = Ui.Panel(p, "About", nil, Column{
            Padding: 20.0,
            Gap: 10.0,
            Row{Gap: 10.0, AlignItems: AlignItems.End, Ui.Display("Oahu", p.Accent, 34.0), Container{Padding: Edges{Bottom: 5.0}, Ui.Mono("Version " + ShellViewModel.VersionText(), p.Muted, 12.5)}},
            Ui.Body("Audible audiobook library manager and converter.", p.Ink, 14.0),
            Ui.Body("© ${DateTime.UtcNow.Year} DavidObando", p.Muted, 13.0),
            Ui.Body("This software is open source licensed to you under GPL version 3.", p.Muted, 13.0),
            Ui.Divider(p),
            Row{
                Gap: 8.0,
                AlignItems: AlignItems.Center,
                Ui.Mono(repo, p.Ink, 12.5),
                Ui.Btn(p, "Open", () -> vm.Shell.OpenUrl(repo), BtnKind.Ghost, false, Icons.Link),
                Ui.Btn(p, "Copy", () -> CopyText(repo), BtnKind.Ghost, false, Icons.Copy),
            },
        })
        let credits = Ui.Panel(p, "Built with", nil, Column{
            Padding: 20.0,
            Gap: 8.0,
            Ui.Body("G# and Goo. Fonts: Barlow Condensed and IBM Plex (SIL Open Font License 1.1).", p.Ink, 13.5),
        })
        return Column{
            Flex: 1.0,
            MinHeight: 0.0,
            Padding: 20.0,
            Gap: 14.0,
            OverflowY: Overflow.Scroll,
            PageTitle("About", nil),
            Row{
                Gap: 16.0,
                AlignItems: AlignItems.Start,
                Column{Flex: 1.0, MinWidth: 0.0, Gap: 16.0, about},
                Column{Flex: 1.0, MinWidth: 0.0, Gap: 16.0, credits},
            },
        }
    }
}
