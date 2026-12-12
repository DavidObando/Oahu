package Oahu.Presentation.Tests

import Oahu.Presentation
import System
import System.Collections.Generic
import System.ComponentModel
import System.IO
import System.Threading.Tasks

/// Records what the view models ask the OS to open.
class RecordingShell : IShellLauncher {
    let Opened List[string] = List[string]()

    func OpenUrl(url string) {
        Opened.Add("url:" + url)
    }

    func OpenFolder(path string) {
        Opened.Add("folder:" + path)
    }
}

/// Window services with canned answers.
class FakePrompts : IUserPrompts {
    var Folder string? = nil
    let Copied List[string] = List[string]()

    func PickFolderAsync(title string, current string?) Task[string?] -> Task.FromResult(Folder)

    func CopyText(text string) {
        Copied.Add(text)
    }
}

/// Collects PropertyChanged names, so tests can prove every event names its
/// property (G# gives nil for [CallerMemberName], gsharp#6478).
class ChangeLog {
    let Names List[string?] = List[string?]()

    init(source INotifyPropertyChanged) {
        source.PropertyChanged += (s object?, e PropertyChangedEventArgs) -> Names.Add(e.PropertyName)
    }

    prop AllNamed bool {
        get {
            for n in Names {
                if string.IsNullOrEmpty(n) {
                    return false
                }
            }
            return true
        }
    }
}

/// A temporary directory removed on dispose. Names stay Windows-safe.
class TempDir : IDisposable {
    let Path string

    init() {
        Path = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "oahu-presentation-tests-" + Guid.NewGuid().ToString("N"))
        Directory.CreateDirectory(Path)
    }

    func Dispose() {
        try {
            Directory.Delete(Path, true)
        } catch (Exception) {
        }
    }
}

class Make {
    shared {
        func Shell(backend FixtureBackend? = nil, shell RecordingShell? = nil, store UiSettingsStore? = nil) ShellViewModel {
            let settings = UserSettings()
            settings.DownloadSettings!!.DownloadDirectory = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "oahu-tests-downloads")
            let vm = ShellViewModel(backend ?? FixtureBackend(), settings, store, shell ?? RecordingShell())
            // Run UI work inline so results are visible when the awaited call returns.
            vm.Ui.Post = (a Action) -> a()
            return vm
        }
    }
}
