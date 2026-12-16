package Oahu.Presentation.Tests

import Oahu.BooksDatabase
import Oahu.Core
import Oahu.Presentation
import System
import System.Collections.Concurrent
import System.Collections.Generic
import System.Reflection
import System.Threading
import System.Threading.Tasks
import Xunit

/// A UI-like context: posted callbacks run one at a time on its own thread.
class SingleThreadContext : SynchronizationContext, IDisposable {
    private let pending BlockingCollection[Action] = BlockingCollection[Action]()
    private let thread Thread

    prop ThreadId int32 -> thread.ManagedThreadId

    init() {
        thread = Thread(() -> {
            SynchronizationContext.SetSynchronizationContext(this)
            for a in pending.GetConsumingEnumerable() {
                a()
            }
        })
        thread.IsBackground = true
        thread.Start()
    }

    override func Post(d SendOrPostCallback, state object?) {
        pending.Add(() -> d(state))
    }

    func Dispose() {
        pending.CompleteAdding()
    }
}

/// An Audible API that only notes which thread each call came in on.
open class ThreadRecordingApi : DispatchProxy {
    let Threads ConcurrentDictionary[string, int32] = ConcurrentDictionary[string, int32]()

    protected override func Invoke(targetMethod MethodInfo?, args[]?object?) object? {
        let name = targetMethod!!.Name
        Threads[name] = Environment.CurrentManagedThreadId
        return switch name {
            case "GetLibraryAsync": Task.FromResult[Oahu.Audible.Json.LibraryResponse?](nil)
            case "DownloadCoverImagesAsync": Task.CompletedTask
            case "VerifyCompletedDownloads": 3
            case "GetBooks": List[Book]()
            default: nil
        }
    }
}

class CoreBackendTests {
    /// The database and file checks block, so they must not run on the UI
    /// thread; their results must still come back to it.
    @Fact
    async func Library_Work_Leaves_The_Ui_Thread_And_Returns_To_It() {
        using let dir = TempDir()
        using let ui = SingleThreadContext()
        let settings = UserSettings()
        let backend = CoreBackend(AudibleClient(settings.ConfigSettings, settings.DownloadSettings, nil, dir.Path), settings)
        let api = DispatchProxy.Create[IAudibleApi, ThreadRecordingApi]()
        backend.api = api
        let done = TaskCompletionSource[int32]()
        ui.Post((s object?) -> {
            let _ = RunAsync(backend, settings, done)
        }, nil)
        let resumedOn = await done.Task.WaitAsync(TimeSpan.FromSeconds(10.0))
        Assert.Equal(ui.ThreadId, resumedOn)
        let threads = (api as ThreadRecordingApi)!!.Threads
        for name in []string{"GetLibraryAsync", "DownloadCoverImagesAsync", "VerifyCompletedDownloads", "GetBooks"} {
            Assert.True(threads.ContainsKey(name), name + " was not called")
            Assert.NotEqual(ui.ThreadId, threads[name])
        }
    }

    private async func RunAsync(backend CoreBackend, settings UserSettings, done TaskCompletionSource[int32]) {
        try {
            let _ = await backend.SyncLibraryAsync()
            await backend.DownloadCoverImagesAsync()
            let reset = await backend.VerifyCompletedDownloadsAsync(settings.DownloadSettings!!, settings.ExportSettings!!)
            Assert.Equal(3, reset)
            Assert.Empty(await backend.GetBooksAsync())
            done.TrySetResult(Environment.CurrentManagedThreadId)
        } catch (e Exception) {
            done.TrySetException(e)
        }
    }
}
