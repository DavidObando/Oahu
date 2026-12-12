package Oahu.Presentation

import Oahu.Aux
import System
import System.Threading
import System.Threading.Tasks

/// How a status reads. Front-ends render it as an icon plus a word, never colour alone.
enum StatusTone {
    Nominal,
    Standby,
    Busy,
    Caution,
    Alert,
    Info
}

/// Services only the window can supply: native dialogs and the clipboard.
/// Nil when headless (tests, snapshot fixtures without a window).
interface IUserPrompts {
    /// Ask for a folder; nil when cancelled.
    func PickFolderAsync(title string, current string?) Task[string?];

    func CopyText(text string);
}

/// Opens links and folders with the OS. Tests pass a recording fake.
interface IShellLauncher {
    func OpenUrl(url string);

    func OpenFolder(path string);
}

/// The real launcher: the OS default browser and file manager.
class SystemShellLauncher : IShellLauncher {
    func OpenUrl(url string) {
        ShellExecute.File(url)
    }

    func OpenFolder(path string) {
        ShellExecute.Directory(path)
    }
}

/// A short message for the toast stack. Always mirrored in the status line too.
data class Notice(Id int64, Title string, Message string, Tone StatusTone) { }

/// Runs actions on the UI thread. The front-end sets `Post` (Goo's
/// `Window.Post`); without it actions go to the SynchronizationContext the
/// object was created on, or run inline when there is none (tests, headless).
class UiThread {
    private let context SynchronizationContext? = SynchronizationContext.Current

    var Post Action[Action]? = nil

    func Run(action Action) {
        if let post = Post {
            post(action)
        } else if let ctx = context {
            ctx.Post((state object?) -> action(), nil)
        } else {
            action()
        }
    }
}

/// An IProgress that reports on the UI thread through a (cref:UiThread).
/// Unlike `Progress[T]`, it does not depend on the context it was created on.
class UiProgress[T] : IProgress[T] {
    private let ui UiThread
    private let handler Action[T]

    init(ui UiThread, handler Action[T]) {
        this.ui = ui
        this.handler = handler
    }

    func Report(value T) {
        ui.Run(() -> handler(value))
    }
}
