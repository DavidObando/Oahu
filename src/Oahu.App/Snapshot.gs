package Oahu.App

import Goo
import Oahu.BooksDatabase
import Oahu.Presentation
import System
import System.Collections.Generic
import System.IO
import System.Linq
import System.Threading
import System.Threading.Tasks

/// Developer aid (OAHU_UI_SNAPSHOT_DIR): render every screen in Deck and
/// Daylight, normal and high contrast, to PNG through Goo's own window
/// capture, then quit. Fixture data only: the backend is FixtureBackend,
/// Oahu's data folder is a temporary directory, and folder pickers,
/// clipboard and links do nothing. OAHU_UI_SNAPSHOT_CONTRAST=1 renders only
/// the high-contrast variants.
partial class Shell {
    private async func SnapshotAsync(dir string) {
        Directory.CreateDirectory(dir)
        SeedCovers()
        try {
            await vm.InitializeAsync()
        } catch (e Exception) {
            Console.Error.WriteLine("Startup failed: " + e.Message)
        }
        let hcOnly = forceContrast
        let contrasts = if hcOnly { []bool{true} } else { []bool{false, true} }
        let themes = []ThemeChoice{ThemeChoice.Deck, ThemeChoice.Daylight}
        for hc in contrasts {
            forceContrast = hc
            for t in themes {
                SetTheme(t, false)
                let prefix = ThemeName(t) + (if hc { "-hc" } else { "" }) + "-"
                await CaptureThemeAsync(dir, prefix)
            }
        }
        if !hcOnly {
            forceContrast = false
            for extra in []ThemeChoice{ThemeChoice.Unit01, ThemeChoice.Unit02, ThemeChoice.Mono} {
                SetTheme(extra, false)
                page = "library"
                library.ShowBook("B0FIX00003")
                await CaptureAsync(dir, ThemeName(extra) + "-library")
            }
        }
        Console.WriteLine("Snapshots written to " + dir)
        closeApproved = true
        window?.RequestClose()
    }

    private async func CaptureThemeAsync(dir string, prefix string) {
        // Library: the first book's details, then a few checked rows.
        page = "library"
        library.DeselectAll()
        library.FilterText = ""
        library.ShowBook("B0FIX00003")
        await CaptureAsync(dir, prefix + "library")
        library.SetSelection([]string{"B0FIX00002", "B0FIX00007", "B0FIX00009"})
        library.ShowBook("B0FIX00007")
        await CaptureAsync(dir, prefix + "library-selected")
        library.FilterText = "zzz"
        await CaptureAsync(dir, prefix + "library-nomatch")
        library.FilterText = ""
        accountOpen = true
        await CaptureAsync(dir, prefix + "account")
        accountOpen = false

        // Busy overlay and a toast.
        vm.SetBusy(true, "Updating library...")
        await CaptureAsync(dir, prefix + "busy")
        vm.SetBusy(false, "Ready", StatusTone.Nominal)
        let n = vm.Notify("Download complete", "\"Pride and Prejudice\" has been downloaded and decrypted.", StatusTone.Nominal)
        await CaptureAsync(dir, prefix + "toast")
        vm.DismissNotice(n.Id)

        // Downloads: idle queue, then a run in progress (simulated, nothing is fetched).
        library.QueueSelected()
        library.DeselectAll()
        page = "downloads"
        await CaptureAsync(dir, prefix + "downloads")
        let original = downloads.Runner
        let gate = TaskCompletionSource[bool](TaskCreationOptions.RunContinuationsAsynchronously)
        downloads.Runner = (items IReadOnlyList[DownloadItem]) -> gate.Task
        let run = downloads.RunAsync()
        let items = downloads.Items.ToList()
        if items.Count >= 3 {
            items[0].UpdateState(EConversionState.Unlocking)
            items[0].UpdateProgress(0.82)
            items[1].UpdateState(EConversionState.Downloading)
            items[1].UpdateProgress(0.31)
        }
        downloads.UpdateOverallProgress(0.38, "Processing 0 of ${items.Count}...")
        vm.SetStatus("Downloading...", StatusTone.Busy)
        await CaptureAsync(dir, prefix + "downloads-running")
        gate.SetResult(true)
        await run
        downloads.Runner = original
        downloads.Clear()
        downloads.UpdateOverallProgress(0.0, "Idle")
        vm.SetStatus("Ready", StatusTone.Nominal)

        page = "settings"
        await CaptureAsync(dir, prefix + "settings")
        page = "about"
        await CaptureAsync(dir, prefix + "about")

        // Signed out, then the setup wizard signs the fixture account in again.
        page = "library"
        await vm.SignOutAsync()
        await CaptureAsync(dir, prefix + "signed-out")
        for notice in vm.Notices.ToList() {
            vm.DismissNotice(notice.Id)
        }
        let signIn = vm.SignInAsync()
        if let w = vm.Wizard {
            await CaptureAsync(dir, prefix + "wizard-marketplace")
            w.Next()
            await CaptureAsync(dir, prefix + "wizard-signin")
            w.UseDirectLogin = false
            await CaptureAsync(dir, prefix + "wizard-browser")
            w.PreviewChallenge(SampleCaptcha(), "Please enter the text shown in the image:", true, "Enter CAPTCHA text", "Submit")
            await CaptureAsync(dir, prefix + "wizard-challenge")
            w.CancelChallenge()
            w.PastedResponseUrl = "https://example.invalid/return?code=fixture"
            await w.SubmitResponseUrlAsync()
            await CaptureAsync(dir, prefix + "wizard-alias")
            w.Next()
            await CaptureAsync(dir, prefix + "wizard-download")
            w.Next()
            await CaptureAsync(dir, prefix + "wizard-export")
            w.Next()
            await CaptureAsync(dir, prefix + "wizard-done")
            w.Finish()
        }
        await signIn
        for notice in vm.Notices.ToList() {
            vm.DismissNotice(notice.Id)
        }
    }

    private async func CaptureAsync(dir string, name string) {
        guard let w = window else {
            return
        }
        ApplyTheme()
        Rebuild()
        await Task.Delay(400)
        try {
            using let cts = CancellationTokenSource(800)
            let _ = await w.NextPresentationAsync(cts.Token)
        } catch (OperationCanceledException) {
        }
        let result = await w.CaptureAsync()
        if result.IsSuccess {
            if let cap = result.Capture {
                cap.SavePng(Path.Combine(dir, name + ".png"))
                Console.WriteLine("snapshot " + name)
            }
        } else {
            Console.Error.WriteLine("Capture failed for ${name}: ${result.Status} ${result.Error}")
        }
    }

    /// Abstract generated covers for the fixture books (no real artwork).
    private func SeedCovers() {
        let hues = []float64{18.0, 200.0, 140.0, 280.0, 45.0, 330.0, 95.0, 230.0, 5.0, 170.0, 300.0, 60.0}
        var i = 0
        for asin in FixtureLibrary.Books().Select((b Book) -> b.Asin ?? "") {
            covers[asin] = GeneratedCover(hues[i % hues.Length], i)
            i += 1
        }
    }

    private func GeneratedCover(hue float64, seed int32) ImageSource {
        let size = 240
        let pixels = [size * size * 4]uint8
        let ground = Color.Hsl(hue, 0.35, 0.22)
        let band = Color.Hsl(hue, 0.55, 0.52)
        let light = Color.Hsl((hue + 30.0) % 360.0, 0.30, 0.86)
        for y in 0 ... size {
            for x in 0 ... size {
                var c = ground
                let fy = float64(y) / float64(size)
                let fx = float64(x) / float64(size)
                if fy > 0.58 && fy < 0.66 {
                    c = band
                } else if fy > 0.70 && fy < 0.72 {
                    c = light
                } else {
                    let dx = fx - 0.5
                    let dy = fy - (0.30 + float64(seed % 3) * 0.02)
                    if dx * dx + dy * dy < 0.035 {
                        c = light
                    } else if (x + y + seed * 7) % 24 < 2 {
                        c = Color.Lerp(ground, band, 0.25)
                    }
                }
                let o = (y * size + x) * 4
                pixels[o] = c.R
                pixels[o + 1] = c.G
                pixels[o + 2] = c.B
                pixels[o + 3] = uint8(255)
            }
        }
        return ImageSource(size, size, pixels)
    }

    /// A made-up CAPTCHA-like image, PNG-encoded the way Audible sends one.
    private func SampleCaptcha() []uint8 {
        let w = 200
        let h = 70
        let pixels = [w * h * 4]uint8
        let rnd = Random(7)
        for y in 0 ... h {
            for x in 0 ... w {
                let wave = Math.Sin(float64(x) / 9.0) * 8.0 + 35.0
                let ink = Math.Abs(float64(y) - wave) < 3.0 && (x / 22) % 2 == 0
                let noise = rnd.Next(0, 40)
                let v = if ink { 40 + noise } else { 225 - noise }
                let o = (y * w + x) * 4
                pixels[o] = uint8(v)
                pixels[o + 1] = uint8(v)
                pixels[o + 2] = uint8(v)
                pixels[o + 3] = uint8(255)
            }
        }
        using let img = ImageSource(w, h, pixels)
        return img.EncodePng()
    }
}
